import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

// The clients use the installed Auth and Realtime SDKs and Phoenix v2 encoding.
// Only the auth endpoint and the other end of the WebSocket are in memory.
export function createRealtimeFixture() {
  const sockets = new Set();
  const online = new Map();
  const broadcasts = [];
  const presenceTopic = "realtime:world:panda-village";
  const delayed = new Map();

  function publishPresence() {
    const state = Object.fromEntries([...online].map(([id, meta]) =>
      [id, { metas: [meta] }]));
    for (const socket of sockets) {
      if (socket.topics.has(presenceTopic)) socket.deliver(null, null, presenceTopic, "presence_state", state);
    }
  }

  function receive(socket, packet) {
    let join, ref, topic, event, payload;
    if (typeof packet === "string") {
      [join, ref, topic, event, payload] = JSON.parse(packet);
    } else {
      const bytes = Buffer.from(packet);
      assert.equal(bytes[0], 3, "Supabase v2 broadcast push");
      let offset = 7;
      const field = (size) => {
        const value = bytes.subarray(offset, offset + size).toString();
        offset += size;
        return value;
      };
      join = field(bytes[1]);
      ref = field(bytes[2]);
      topic = field(bytes[3]);
      const name = field(bytes[4]);
      field(bytes[5]);
      event = "broadcast";
      payload = { type: event, event: name, payload: JSON.parse(bytes.subarray(offset).toString()) };
    }
    const reply = () => socket.deliver(join, ref, topic, "phx_reply", { status: "ok", response: {} });
    if (event === "phx_join") {
      const subscribed = () => {
        socket.topics.add(topic);
        reply();
        if (topic === presenceTopic) publishPresence();
      };
      const hold = delayed.get(socket.id + topic);
      if (hold) hold.push(subscribed);
      else subscribed();
    } else if (event === "presence" && payload.event === "track") {
      online.set(socket.id, { ...payload.payload, phx_ref: join });
      reply();
      publishPresence();
    } else if (event === "broadcast") {
      assert(topic === presenceTopic || topic === presenceTopic + ":player:" + socket.id);
      broadcasts.push({ sender: socket.id, topic, ...payload });
      for (const peer of sockets) {
        if (peer !== socket && peer.topics.has(topic)) peer.deliver(null, null, topic, event, payload);
      }
      reply();
    } else if (event === "phx_leave") {
      socket.topics.delete(topic);
      if (topic === presenceTopic) { online.delete(socket.id); publishPresence(); }
      reply();
    } else if (event === "heartbeat" || event === "access_token") {
      reply();
    } else {
      throw new Error("Unexpected Realtime event " + event);
    }
  }

  async function clientFor(id) {
    class TestSocket {
      readyState = 0;
      topics = new Set();
      id = id;
      constructor() {
        sockets.add(this);
        queueMicrotask(() => { this.readyState = 1; this.onopen?.(); });
      }
      deliver(join, ref, topic, event, payload) {
        const data = JSON.stringify([join, ref, topic, event, payload]);
        queueMicrotask(() => { if (this.readyState === 1) this.onmessage?.({ data }); });
      }
      send(packet) { queueMicrotask(() => receive(this, packet)); }
      close(code = 1000) {
        this.readyState = 3;
        sockets.delete(this);
        online.delete(id);
        publishPresence();
        this.onclose?.({ code, reason: "", wasClean: code === 1000 });
      }
    }
    const user = { id, aud: "authenticated", role: "authenticated", is_anonymous: true, app_metadata: {}, user_metadata: {} };
    const str = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");
    const token = [str({ alg: "HS256", typ: "JWT" }), str({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 }), "dGVzdA"].join(".");
    const client = createClient("http://127.0.0.1:54321", "fixture-only", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "test-" + id },
      realtime: { transport: TestSocket, timeout: 1500 },
      global: { fetch: async (url) => {
        assert.equal(new URL(url).pathname, "/auth/v1/signup");
        return Response.json({ user, access_token: token, refresh_token: "fixture-refresh", expires_in: 3600, token_type: "bearer" });
      } },
    });
    const { error } = await client.auth.signInAnonymously();
    assert.equal(error, null);
    return client;
  }
  function holdPeerSubscription(subscriber, publisher) {
    const key = subscriber + presenceTopic + ":player:" + publisher;
    const pending = [];
    delayed.set(key, pending);
    return () => {
      delayed.delete(key);
      pending.forEach(join => join());
    };
  }
  function disconnect(id) {
    for (const socket of sockets) if (socket.id === id) socket.close(1006);
  }
  return { clientFor, broadcasts, holdPeerSubscription, disconnect };
}
