import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

function storage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}
const external = value => JSON.parse(JSON.stringify(value));

test("offline walk earns four unique souvenirs and restores them after revisiting with another nickname", () => {
  const localStorage = storage();
  let now = 160000, elapsed = 0, updateFrame;
  const globals = { localStorage, Date: class extends Date { static now() { return now; } } };
  const deps = {
    react: { useRef: value => ({ current: value }), useEffect() {} },
    "@react-three/fiber": { useFrame: callback => { updateFrame = callback; } },
    "@react-three/drei": {},
    "./PandaModel": {},
    "@/lib/player/atelierModelProfiles": {},
  };
  const cache = new Map();
  const source = path => loadSource(path, deps, globals, cache);
  const { useSouvenirs, localVisitorId } = source("src/stores/souvenirStore.ts");
  const { WorldTransport } = source("src/lib/multiplayer/WorldTransport.ts");
  const greetings = source("src/runtime/residentGreetings.ts");
  const transport = new WorldTransport(null, null, {
    greeting: greetings.receiveGreeting, addMessage() {}, removePlayer() {}, reset() {},
  }, () => now);
  transport.activate();
  const { VillageResidents } = source("src/components/world/VillageResidents.tsx");
  VillageResidents({ broadcastGreeting: transport.broadcastGreeting });
  const frame = source("src/runtime/worldFrameState.ts").worldFrameState;
  const walk = source("src/constants/world/riverWalk.ts");
  const world = source("src/constants/world/index.ts");
  const { checkCollision } = source("src/utils/collision.ts");
  const { findPath } = source("src/utils/pathfinder.ts");
  const { PlayerController, EMPTY_PLAYER_KEYS } = source("src/domain/player/controller.ts");
  const player = new PlayerController({
    benches: world.BENCHES, boards: world.NOTICE_BOARDS, bamboo: world.BAMBOO,
    isHarvested: () => false, collision: checkCollision, findPath,
  }, walk.RIVER_GATE);
  const commands = { move: null, emote: null, sit: 0, harvest: 0 };
  const input = { delta: 1 / 60, keys: { ...EMPTY_PLAYER_KEYS }, commands, camera: { x: 12, z: 29 }, disabled: false };
  const tick = () => {
    elapsed += input.delta;
    now = 160000 + Math.round(elapsed * 1000);
    const { pose, emoting } = player.step(input);
    frame.publishPlayer(pose, pose.ry, pose.anim, emoting, elapsed);
    updateFrame({ clock: { elapsedTime: elapsed } });
    return pose;
  };
  const moveTo = point => {
    commands.move = { x: point.x, z: point.z, requestId: (commands.move?.requestId ?? 0) + 1 };
    let pose;
    for (let i = 0; i < 1800; i++) {
      pose = tick();
      if (Math.hypot(point.x - pose.x, point.z - pose.z) <= 0.24) return;
    }
    assert.fail("walk stopped at " + JSON.stringify(pose) + " en route to " + JSON.stringify(point));
  };

  const original = localVisitorId();
  localStorage.setItem("panda-village:nickname", "첫산책");
  input.keys.emoteWave = true;
  tick();
  assert(greetings.lastGreeting("repa"));
  assert.deepEqual([...useSouvenirs.getState().owned], ["sticker"]);
  input.keys.emoteWave = false;
  moveTo({ x: walk.RIVER_BENCH.x, z: walk.RIVER_BENCH.z - 1.3 });
  commands.sit++;
  for (let i = 0; i < 180; i++) tick();
  assert(useSouvenirs.getState().owned.includes("postcard"));
  commands.sit++;
  tick();
  moveTo(walk.STONE_BEACH);
  moveTo(walk.LEAF_CLEARING);
  assert.deepEqual([...useSouvenirs.getState().owned].sort(), ["bookmark", "pebble", "postcard", "sticker"]);
  moveTo(walk.RIVER_GATE);

  for (let i = 0; i < 4; i++) useSouvenirs.getState().collect("pebble");
  assert.equal(useSouvenirs.getState().owned.length, 4);
  localStorage.setItem("panda-village:nickname", "다시왔어");
  const revisit = loadSource("src/stores/souvenirStore.ts", {}, { localStorage });
  revisit.useSouvenirs.getState().restore();
  assert.equal(revisit.localVisitorId(), original);
  assert.deepEqual([...revisit.useSouvenirs.getState().owned].sort(), [...useSouvenirs.getState().owned].sort());
  assert.equal(revisit.useSouvenirs.getState().latest, null);
  const otherStorage = storage();
  otherStorage.setItem("panda-village:nickname", "다시왔어");
  const other = loadSource("src/stores/souvenirStore.ts", {}, { localStorage: otherStorage });
  other.useSouvenirs.getState().restore();
  assert.notEqual(other.localVisitorId(), original);
  assert.equal(other.useSouvenirs.getState().owned.length, 0);
});

test("residents can finish every route, meet and return to their routines despite repeated waves", () => {
  const { residentAt, readGreeting, residentScene, preferredGreeting, GREETING_DURATION } = loadSource("src/domain/residents.ts");
  const { RESIDENT_IDS, ROUTINE_SECONDS } = loadSource("src/constants/world/residents.ts");
  const { checkCollision } = loadSource("src/utils/collision.ts");
  for (const id of RESIDENT_IDS) {
    for (let time = 0; time < ROUTINE_SECONDS * 1000; time += 100) {
      const pose = residentAt(id, time);
      assert.equal(checkCollision(pose.x, pose.z), false, id + " at " + time);
      assert.deepEqual(external(pose), external(residentAt(id, time + ROUTINE_SECONDS * 1000)));
    }
  }
  assert.match(residentAt("remi", 58000).line, /레파/);
  assert.match(residentAt("repa", 61000).line, /꽃잎/);
  const pose = residentAt("repa", 600);
  const earlier = { resident: "repa", at: 600, x: pose.x, z: pose.z };
  const later = { ...earlier, at: 700, x: pose.x + 1 };
  assert.equal(preferredGreeting(earlier, later, 700), earlier);
  assert.equal(preferredGreeting(later, earlier, 700), earlier);
  assert.deepEqual(external(residentScene("repa", 600 + GREETING_DURATION, earlier)), external(residentAt("repa", 600 + GREETING_DURATION)));
  const walking = residentAt("remi", 8500);
  const wave = { resident: "remi", at: 8500, x: walking.x, z: walking.z + 0.5 };
  assert.equal(residentScene("remi", 9500, wave).speed, 0);
  const returning = residentScene("remi", 11300, wave);
  const previous = residentScene("remi", 11299, wave);
  const measuredSpeed = Math.hypot(returning.x - previous.x, returning.z - previous.z) * 1000;
  assert(Math.abs(measuredSpeed - returning.speed) < 0.002);
  for (const value of [null, { ...earlier, resident: "stranger" }, { ...earlier, at: 10000 }, { ...earlier, at: -5000 }, { ...earlier, x: Infinity }, { ...earlier, x: 70 }]) {
    assert.equal(readGreeting(value, 700), null);
  }
});

test("local souvenir collection works on an insecure LAN origin with storage disabled", () => {
  const localStorage = { getItem() { throw new Error("unavailable"); }, setItem() { throw new Error("unavailable"); } };
  const { useSouvenirs, localVisitorId } = loadSource("src/stores/souvenirStore.ts", {}, {
    localStorage, crypto: { getRandomValues: array => crypto.getRandomValues(array) },
  });
  const id = localVisitorId();
  assert.match(id, /^local-[a-f0-9-]{36}$/);
  assert.equal(localVisitorId(), id);
  useSouvenirs.getState().collect("unknown-id");
  useSouvenirs.getState().collect("pebble");
  useSouvenirs.getState().collect("pebble");
  useSouvenirs.getState().restore();
  assert.deepEqual([...useSouvenirs.getState().owned], ["pebble"]);
});

test("the server clock corrects a skewed device, then keeps advancing when the network drops", async () => {
  let local = 40000;
  const server = loadSource("src/app/api/village-clock/route.ts", {}, {
    Date: class extends Date { static now() { return local + 10000; } }, Response,
  });
  let offline = false;
  const clock = loadSource("src/runtime/villageClock.ts", {}, {
    Date: class extends Date { static now() { return local; } },
    fetch: async (url, options) => {
      assert.equal(url, "/api/village-clock");
      assert.equal(options.cache, "no-store");
      if (offline) throw new TypeError("offline");
      local += 25;
      const response = server.GET();
      assert.equal(response.headers.get("cache-control"), "no-store");
      local += 25;
      return response;
    },
  });
  const controller = new AbortController();
  await clock.syncVillageClock(controller.signal);
  assert.equal(clock.villageNow(), local + 10000);
  offline = true;
  local += 45000;
  await clock.syncVillageClock(controller.signal);
  assert.equal(clock.villageNow(), local + 10000);
});
