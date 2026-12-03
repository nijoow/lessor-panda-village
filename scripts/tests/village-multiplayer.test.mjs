import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./helpers/load-source.mjs";
import { createRealtimeFixture } from "./helpers/village-realtime-fixture.mjs";

const repaVisitor = "11111111-1111-4111-8111-111111111111";
const remiVisitor = "22222222-2222-4222-8222-222222222222";
const settle = () => new Promise(resolve => setImmediate(resolve));
async function until(predicate) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert(predicate(), "clients did not converge");
}
const plain = value => JSON.parse(JSON.stringify(value));

test("two independent visitors share their first chat, poses and current resident greetings through the SDK", async t => {
  const fixture = createRealtimeFixture();
  let now = 160_000;
  async function visit(id, nickname, skew) {
    const localDate = class extends Date { static now() { return now + skew; } };
    const globals = { Date: localDate, setInterval, clearInterval,
      crypto: { getRandomValues: array => crypto.getRandomValues(array) },
      fetch: async () => Response.json({ now }) };
    const cache = new Map();
    const source = path => loadSource(path, {}, globals, cache);
    const clock = source("src/runtime/villageClock.ts");
    const greetings = source("src/runtime/residentGreetings.ts");
    const domain = source("src/domain/residents.ts");
    const { WorldTransport } = source("src/lib/multiplayer/WorldTransport.ts");
    const { RIVER_GATE } = source("src/constants/world/riverWalk.ts");
    const { PLAYER_ANIM } = source("src/constants/playerAnimations.ts");
    const client = await fixture.clientFor(id);
    const { useChatStore } = source("src/stores/chatStore.ts");
    await clock.syncVillageClock(new AbortController().signal);
    assert.equal(clock.villageNow(), now);
    const transport = new WorldTransport(client, { id, nickname, worldKey: "panda-village" }, {
      ...useChatStore.getState(), greeting: greetings.receiveGreeting,
    }, localDate.now, clock.villageNow);
    async function connect() {
      transport.activate();
      await until(() => transport.getSnapshot().connectionStatus === "connected");
    }
    t.after(async () => {
      transport.deactivate();
      await settle();
      client.realtime.disconnect();
      await client.auth.stopAutoRefresh();
    });
    await connect();
    return { transport, get messages() { return useChatStore.getState().chatLog; }, connect, RIVER_GATE, PLAYER_ANIM,
      repeatStateRequest: payload => client.getChannels().find(channel => channel.topic === "realtime:world:panda-village")
        .send({ type: "broadcast", event: "request_state", payload }),
      pose: id => plain(domain.residentScene(id, clock.villageNow(), greetings.lastGreeting(id))),
      greet: (id, offset = 0.3) => {
        const p = domain.residentAt(id, clock.villageNow());
        transport.broadcastGreeting({ resident: id, x: p.x + offset, z: p.z, at: clock.villageNow() });
      } };
  }

  const a = await visit(repaVisitor, "딴청 피우는 밤톨", 42_000);
  a.greet("repa");
  a.greet("remi");
  now += 880;
  const release = fixture.holdPeerSubscription(repaVisitor, remiVisitor);
  const b = await visit(remiVisitor, "꽃 구경하는 다람쥐", -30_000);
  b.transport.broadcastChat("안녕, 방금 왔어!");
  await settle();
  release();
  await until(() => a.messages.length === 1 && !!b.transport.getPlayerData(repaVisitor));
  assert.equal(a.messages[0].id, remiVisitor);
  assert.equal(a.messages[0].nickname, "꽃 구경하는 다람쥐");
  assert.equal(a.messages[0].timestamp, now + 42_000);
  assert.equal(b.messages.length, 1);
  const request = fixture.broadcasts.find(e => e.event === "request_state" && e.payload.target === remiVisitor);
  assert.equal(fixture.broadcasts.filter(e => e.event === "chat_recovery").length, 1);
  await a.repeatStateRequest(request.payload);
  await settle();
  assert.equal(fixture.broadcasts.filter(e => e.event === "chat_recovery").length, 1);
  const spawn = b.transport.getPlayerData(repaVisitor);
  assert.deepEqual([spawn.x, spawn.z, spawn.ry], [a.RIVER_GATE.x, a.RIVER_GATE.z, a.RIVER_GATE.ry]);
  for (const id of ["repa", "remi"]) {
    assert.deepEqual(a.pose(id), b.pose(id));
    assert.match(b.pose(id).line, /안녕/);
  }
  a.transport.broadcastMove({ x: -28, z: 30, y: 0, ry: 1.5, anim: a.PLAYER_ANIM.WALK });
  await until(() => b.transport.getPlayerData(repaVisitor)?.x === -28);
  assert.equal(b.transport.getPlayerData(repaVisitor).nickname, "딴청 피우는 밤톨");
  assert.equal(b.transport.getPlayerData(repaVisitor).anim, a.PLAYER_ANIM.WALK);
  now += 6000;
  a.greet("repa", 1);
  b.greet("repa", -1);
  now += 1000;
  await settle();
  assert.match(a.pose("repa").line, /안녕/);
  assert.deepEqual(b.pose("repa"), a.pose("repa"));
  assert.equal(a.messages.length, 1, "state recovery must not duplicate an earlier chat");
  a.transport.broadcastChat("다음 방문에는 남지 않는 대화");
  await until(() => b.messages.length === 2);
  fixture.disconnect(remiVisitor);
  await until(() => b.transport.getSnapshot().connectionStatus === "error");
  b.transport.broadcastChat("연결 끊김");
  assert.equal(b.messages.length, 2);
  await until(() => a.transport.getPlayerData(remiVisitor) === undefined);
  now += 30;
  a.greet("remi");
  now += 900;
  await b.connect();
  await until(() => b.pose("remi").line.includes("안녕"));
  assert.equal(b.messages.length, 0, "a new visit cannot recover messages sent in the previous visit");
  assert.equal(fixture.broadcasts.filter(e => e.event === "chat_recovery").length, 1);
  assert.deepEqual(b.pose("remi"), a.pose("remi"));
  now += 4000;
  assert.deepEqual(a.pose("remi"), b.pose("remi"));
  assert.doesNotMatch(b.pose("remi").line, /안녕/);
  assert(fixture.broadcasts.some(e => e.event === "request_state"));
});
