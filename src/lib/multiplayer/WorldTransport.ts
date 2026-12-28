import { preferredGreeting, readGreeting, type Greeting } from "@/domain/residents";
import { RESIDENT_IDS, type ResidentId } from "@/constants/world/residents";
import type { PlaceId } from "@/constants/world/places";
import { RIVER_GATE } from "@/constants/world/riverWalk";
import { createUuid } from "@/utils/uuid";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { ClientDatabase } from "@/types/clientDatabase";
import type {
  ChatMessage,
  MultiplayerConnectionStatus,
  PlayerState,
} from "@/types/multiplayer";
import type { PlayerPose } from "@/domain/player";
import { GLOBAL_WORLD_KEY } from "@/domain/world";
import { PLAYER_ANIM } from "@/constants/playerAnimations";
import {
  decodeChat,
  decodeMove,
  discoveryTopic,
  isPlayerId,
  playerTopic,
} from "./protocol";

interface Snapshot {
  remotePlayerIds: string[];
  connectionStatus: MultiplayerConnectionStatus;
  guestbookRevision: number;
}
interface ChatPort {
  addMessage(message: ChatMessage): void;
  removePlayer(id: string): void;
  reset(): void;
  greeting?(event: Greeting): void;
}
const CHAT_REPLAY_MS = 3000;
interface RecentChat {
  sentAt: number;
  nickname: string;
  message: string;
  waiting: Set<string>;
}
interface Context {
  root: RealtimeChannel | null;
  own: RealtimeChannel | null;
  rootReady: boolean;
  ownReady: boolean;
  joining: boolean;
  heartbeat: ReturnType<typeof setInterval> | null;
  peers: Map<string, RealtimeChannel>;
  lastChatAt: Map<string, number>;
  visit: string;
  recentChats: RecentChat[];
  lastStateReply: number;
}

/** Owns channel/auth/heartbeat lifetimes. React only observes UI-sized changes. */
export class WorldTransport {
  private snapshot: Snapshot = {
    remotePlayerIds: [],
    connectionStatus: "idle",
    guestbookRevision: 0,
  };
  private listeners = new Set<() => void>();
  private players = new Map<string, PlayerState>();
  private context: Context | null = null;
  private greetings: Partial<Record<ResidentId, Greeting>> = {};
  private placeId: PlaceId = "village";
  private latestPose: PlayerPose = {
    ...RIVER_GATE,
    y: 0,
    anim: PLAYER_ANIM.IDLE,
  };

  constructor(
    private readonly client: SupabaseClient<ClientDatabase> | null,
    private readonly identity: {
      id: string;
      nickname: string;
      worldKey: string;
    } | null,
    private readonly chat: ChatPort,
    private readonly now = Date.now,
    private readonly sceneNow = now,
  ) {}

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getPlayerData = (id: string) => {
    const player = this.players.get(id);
    return player?.placeId === this.placeId ? player : undefined;
  };
  setPlace(placeId: PlaceId, arrival: typeof RIVER_GATE) {
    if (this.placeId === placeId) return;
    this.placeId = placeId;
    this.latestPose = { ...arrival, y: 0, anim: PLAYER_ANIM.IDLE };
    this.publishIds();
    this.sendLatest();
  }
  private update(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  private current(context: Context) {
    return this.context === context;
  }
  private publishIds() {
    const ids = [...this.players.values()].filter(player => player.placeId === this.placeId).map(player => player.id).sort();
    if (
      ids.length !== this.snapshot.remotePlayerIds.length ||
      ids.some((id, index) => id !== this.snapshot.remotePlayerIds[index])
    )
      this.update({ remotePlayerIds: ids });
  }
  private dropPlayer(id: string) {
    this.players.delete(id);
    this.chat.removePlayer(id);
    this.publishIds();
  }
  private removePeers(context: Context) {
    for (const [id, channel] of context.peers) {
      void this.client?.removeChannel(channel);
      this.chat.removePlayer(id);
    }
    context.peers.clear();
    context.lastChatAt.clear();
    this.players.clear();
    this.publishIds();
  }
  activate = () => {
    this.deactivate();
    this.chat.reset();
    const identity = this.identity;
    if (
      !this.client ||
      !identity ||
      !isPlayerId(identity.id) ||
      identity.worldKey !== GLOBAL_WORLD_KEY
    )
      return;
    const context: Context = {
      root: null,
      own: null,
      rootReady: false,
      ownReady: false,
      joining: false,
      heartbeat: null,
      peers: new Map(),
      lastChatAt: new Map(),
      visit: "",
      recentChats: [],
      lastStateReply: -Infinity,
    };
    this.context = context;
    this.update({ connectionStatus: "connecting" });
    void this.connect(context).catch(() => {
      if (this.current(context)) this.fail(context);
    });
  };
  deactivate = () => {
    const context = this.context;
    this.context = null;
    if (context) {
      if (context.heartbeat !== null) clearInterval(context.heartbeat);
      this.removePeers(context);
      if (context.root) void this.client?.removeChannel(context.root);
      if (context.own) void this.client?.removeChannel(context.own);
    }
    this.update({ connectionStatus: "idle", remotePlayerIds: [] });
  };
  private fail(context: Context) {
    if (context.heartbeat !== null) clearInterval(context.heartbeat);
    context.heartbeat = null;
    this.removePeers(context);
    this.update({ connectionStatus: "error" });
  }
  private async connect(context: Context) {
    const client = this.client!,
      identity = this.identity!;
    const {
      data: { session },
      error,
    } = await client.auth.getSession();
    if (!this.current(context)) return;
    if (error || !session || session.user.id !== identity.id) {
      this.fail(context);
      return;
    }
    await client.realtime.setAuth(session.access_token);
    if (!this.current(context)) return;
    context.root = client.channel(discoveryTopic, {
      config: { private: true, presence: { key: identity.id } },
    });
    context.own = client.channel(playerTopic(identity.id), {
      config: { private: true, broadcast: { ack: false, self: false } },
    });
    context.root
      .on("presence", { event: "sync" }, () => {
        if (this.current(context) && this.snapshot.connectionStatus === "connected") {
          this.syncPeers(context);
        }
      })
      .on("broadcast", { event: "request_state" }, ({ payload }) => {
        if (!this.current(context) || this.snapshot.connectionStatus !== "connected" ||
            payload?.target !== identity.id || typeof payload.visit !== "string" || !isPlayerId(payload.visit)) return;
        const now = this.now();
        for (const chat of context.recentChats) {
          const age = now - chat.sentAt;
          if (age < 0 || age > CHAT_REPLAY_MS || !chat.waiting.delete(payload.visit)) continue;
          void context.own!.send({
            type: "broadcast", event: "chat_recovery",
            payload: { visit: payload.visit, age, sentAt: chat.sentAt, nickname: chat.nickname, message: chat.message },
          });
        }
        if (now - context.lastStateReply < 120) return;
        context.lastStateReply = now;
        this.sendLatest(true);
      })
      .on("broadcast", { event: "guestbook" }, () => {
        if (this.current(context))
          this.update({
            guestbookRevision: this.snapshot.guestbookRevision + 1,
          });
      })
      .subscribe((status) => this.channelStatus(context, "root", status));
    context.own.subscribe((status) =>
      this.channelStatus(context, "own", status),
    );
  }
  private channelStatus(
    context: Context,
    kind: "root" | "own",
    status: string,
  ) {
    if (!this.current(context)) return;
    if (status === "SUBSCRIBED") {
      if (kind === "root") context.rootReady = true;
      else context.ownReady = true;
      void this.ready(context).catch(() => {
        if (this.current(context)) this.fail(context);
      });
    } else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
      if (kind === "root") context.rootReady = false;
      else context.ownReady = false;
      this.fail(context);
    }
  }
  private async ready(context: Context) {
    if (!context.rootReady || !context.ownReady || context.joining) return;
    context.joining = true;
    try {
      context.visit = createUuid();
      const result = await context.root!.track({
        online_at: new Date(this.now()).toISOString(),
        visit: context.visit,
      });
      if (!this.current(context) || !context.rootReady || !context.ownReady)
        return;
      if (result !== "ok") {
        this.fail(context);
        return;
      }
      this.update({
        connectionStatus: "connected",
        guestbookRevision: this.snapshot.guestbookRevision + 1,
      });
      this.syncPeers(context);
      this.sendLatest(true);
      if (context.heartbeat !== null) clearInterval(context.heartbeat);
      context.heartbeat = setInterval(() => this.sendLatest(true), 2000);
    } finally {
      context.joining = false;
    }
  }
  private syncPeers(context: Context) {
    // Presence discovers candidates; it cannot create a player or choose a pose/name.
    // sync includes all tab metas: one tab leaving must not evict another tab.
    const candidates = new Set(
      Object.keys(context.root!.presenceState())
        .filter((id) => id !== this.identity!.id && isPlayerId(id))
        .slice(0, 64),
    );
    for (const [id, channel] of context.peers) {
      if (!candidates.has(id)) {
        context.peers.delete(id);
        context.lastChatAt.delete(id);
        void this.client!.removeChannel(channel);
        this.dropPlayer(id);
      }
    }
    for (const id of candidates) {
      if (context.peers.has(id)) continue;
      const channel = this.client!.channel(playerTopic(id), {
        config: { private: true },
      });
      context.peers.set(id, channel);
      const valid = () =>
        this.current(context) &&
        context.peers.get(id) === channel &&
        this.snapshot.connectionStatus === "connected";
      // Scope stamps to this sender's subscription. Replay age needs no shared device clock.
      const seenChats = new Set<number>();
      const receiveChat = (payload: unknown, replayAge = 0) => {
        if (!payload || typeof payload !== "object" || !Number.isFinite(replayAge) ||
            replayAge < 0 || replayAge > CHAT_REPLAY_MS) return;
        const receivedAt = this.now() - replayAge;
        if (receivedAt - (context.lastChatAt.get(id) ?? -Infinity) < 300) return;
        const stamp = "sentAt" in payload ? payload.sentAt : null;
        if (typeof stamp === "number" && seenChats.has(stamp)) return;
        const message = decodeChat(id, payload, receivedAt);
        if (!message) return;
        if (typeof stamp === "number" && Number.isSafeInteger(stamp)) {
          seenChats.add(stamp);
          if (seenChats.size > 16) seenChats.delete(seenChats.values().next().value!);
        }
        context.lastChatAt.set(id, receivedAt);
        this.chat.addMessage(message);
      };
      channel
        .on("broadcast", { event: "move" }, ({ payload }) => {
          if (!valid()) return;
          const player = decodeMove(id, payload, this.now());
          if (player) {
            if (Array.isArray(payload.greetings)) {
              for (const value of payload.greetings.slice(0, RESIDENT_IDS.length)) {
                this.acceptGreeting(value);
              }
            }
            const previous = this.players.get(id);
            this.players.set(id, player);
            if (previous?.placeId !== player.placeId) this.publishIds();
          }
        })
        .on("broadcast", { event: "chat" }, ({ payload }) => {
          if (valid()) receiveChat(payload);
        })
        .on("broadcast", { event: "chat_recovery" }, ({ payload }) => {
          if (valid() && payload?.visit === context.visit && typeof payload.age === "number" &&
              Number.isSafeInteger(payload.sentAt)) receiveChat(payload, payload.age);
        })
        .subscribe((status) => {
          if (valid() && status === "SUBSCRIBED") {
            void context.root!.send({
              type: "broadcast", event: "request_state", payload: { target: id, visit: context.visit },
            });
          }
          if (
            valid() &&
            ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)
          )
            this.dropPlayer(id);
        });
    }
  }
  private sendLatest(includeRecentEvents = false) {
    const context = this.context;
    if (!context?.own || this.snapshot.connectionStatus !== "connected") return;
    const now = this.now();
    if (includeRecentEvents) {
      context.recentChats = context.recentChats.filter(chat => chat.waiting.size && now - chat.sentAt <= CHAT_REPLAY_MS);
    }
    void context.own.send({
      type: "broadcast",
      event: "move",
      payload: {
        nickname: this.identity!.nickname, ...this.latestPose, placeId: this.placeId,
        ...(includeRecentEvents ? {
          greetings: Object.values(this.greetings).filter(value => readGreeting(value, this.sceneNow())),
        } : {}),
      },
    });
  }
  private acceptGreeting(value: unknown) {
    const now = this.sceneNow();
    const greeting = readGreeting(value, now);
    if (!greeting) return false;
    const previous = this.greetings[greeting.resident];
    const preferred = preferredGreeting(previous, greeting, now);
    if (previous === preferred) return false;
    this.greetings[greeting.resident] = preferred;
    this.chat.greeting?.(preferred);
    return true;
  }
  broadcastGreeting = (value: Greeting) => {
    if (this.acceptGreeting(value)) this.sendLatest(true);
  };
  broadcastMove = (pose: PlayerPose) => {
    this.latestPose = { ...pose };
    this.sendLatest();
  };
  broadcastChat = (text: string) => {
    const context = this.context;
    if (!context?.own || this.snapshot.connectionStatus !== "connected") return;
    const identity = this.identity!,
      message = decodeChat(
        identity.id,
        { nickname: identity.nickname, message: text },
        this.now(),
      );
    if (!message) return;
    const payload = { nickname: message.nickname, message: message.message, sentAt: message.timestamp };
    // Only sessions already present at send time may recover a missed first broadcast.
    const presence = context.root!.presenceState<{ visit?: string }>();
    const waiting = new Set<string>();
    const recipients = Object.keys(presence).filter(id => isPlayerId(id) && id !== identity.id).slice(0, 64);
    for (const id of recipients) {
      for (const meta of (presence[id] ?? []).slice(0, 4)) {
        if (typeof meta.visit === "string" && isPlayerId(meta.visit)) waiting.add(meta.visit);
      }
    }
    if (waiting.size) context.recentChats = [...context.recentChats.slice(-7), { ...payload, waiting }];
    void context.own.send({
      type: "broadcast",
      event: "chat",
      payload,
    });
    this.chat.addMessage(message);
  };
  broadcastGuestbook = () => {
    if (this.context?.root && this.snapshot.connectionStatus === "connected")
      void this.context.root.send({
        type: "broadcast",
        event: "guestbook",
        payload: {},
      });
  };
}
