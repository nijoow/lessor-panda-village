import assert from "node:assert/strict";
import test from "node:test";
import { Group, InstancedMesh, Mesh, MeshBasicMaterial } from "three";
import { loadSource } from "./helpers/load-source.mjs";

const {
  createPetalRun, getPetalCurrent, getPetalResult, samplePetalRun,
  PETAL_FLIGHT_MS, PETAL_TARGET_POSITION, PETAL_TARGET_RADIUS,
} = loadSource("src/domain/petalBoat.ts");

const strongCurrentAt = Math.PI * 625;
const weakCurrentAt = 3 * strongCurrentAt;

test("the visible current and launch point independently change the outcome", () => {
  assert.equal(getPetalCurrent(0).strength, "medium");
  assert.equal(getPetalCurrent(strongCurrentAt).strength, "strong");
  assert.equal(getPetalCurrent(weakCurrentAt).strength, "weak");
  assert.equal(getPetalResult(createPetalRun(0.31, weakCurrentAt)), "short");
  assert.equal(getPetalResult(createPetalRun(0.31, strongCurrentAt)), "caught");
  assert.equal(getPetalResult(createPetalRun(0.55, strongCurrentAt)), "long");
});

test("the crossing follows the current at release, even when frames are skipped", () => {
  const run = createPetalRun(0.31, strongCurrentAt);
  const start = samplePetalRun(run, strongCurrentAt - 50);
  assert.equal(start.position, run.startPosition);
  assert.equal(start.progress, 0);
  const middle = samplePetalRun(run, strongCurrentAt + PETAL_FLIGHT_MS / 2);
  assert.equal(middle.progress, 0.5);
  assert.equal(middle.position, run.startPosition + run.drift / 2);
  const end = samplePetalRun(run, strongCurrentAt + 60000);
  assert.equal(end.progress, 1);
  assert.equal(end.position, run.startPosition + getPetalCurrent(strongCurrentAt).drift);
  const downstream = createPetalRun(1, strongCurrentAt);
  assert.equal(samplePetalRun(downstream, strongCurrentAt + 60000).position, 1 + downstream.drift);
  for (const sign of [-1, 1]) {
    const post = PETAL_TARGET_POSITION + sign * PETAL_TARGET_RADIUS;
    assert.equal(getPetalResult({ ...run, startPosition: post - run.drift }), "caught");
    assert.notEqual(getPetalResult({ ...run, startPosition: post - run.drift + sign * 0.001 }), "caught");
  }
});

function villageVisit() {
  const items = new Map();
  const localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  const cache = new Map();
  const read = path => loadSource(path, {}, { localStorage }, cache);
  const { usePetalBoatStore: game } = read("src/stores/petalBoatStore.ts");
  const { useSouvenirs: souvenirs } = read("src/stores/souvenirStore.ts");
  return { game, souvenirs, localStorage };
}

test("one action releases a single boat, with instant retries and one saved souvenir", () => {
  const { game, souvenirs, localStorage } = villageVisit();
  const { setLaunchPosition, launch, advance } = game.getState();
  assert.equal(launch(0), false);
  for (const invalid of [-0.1, 1.1, NaN, Infinity]) {
    setLaunchPosition(invalid);
    assert.equal(launch(0), false);
  }
  setLaunchPosition(0.1);
  assert.equal(launch(NaN), false);
  assert.equal(launch(0), true);
  assert.equal(launch(1), false);
  const first = game.getState().run;
  setLaunchPosition(0.4);
  advance(PETAL_FLIGHT_MS - 1);
  assert.equal(game.getState().run, first);
  advance(PETAL_FLIGHT_MS);
  assert.equal(game.getState().run, null);
  assert.equal(game.getState().result, "short");
  assert.equal(game.getState().lastRun, first);
  assert.equal(souvenirs.getState().owned.length, 0);

  // 0.5 lands inside the gate when the flow is weak.
  setLaunchPosition(0.5);
  for (const cycle of [0, 1]) {
    const at = weakCurrentAt + 4 * strongCurrentAt * cycle;
    assert.equal(launch(at), true);
    assert.equal(game.getState().result, null);
    advance(at + PETAL_FLIGHT_MS);
    assert.equal(game.getState().result, "caught");
  }
  assert.deepEqual([...souvenirs.getState().owned], ["petalSail"]);
  const revisit = loadSource("src/stores/souvenirStore.ts", {}, { localStorage }).useSouvenirs;
  revisit.getState().restore();
  assert.deepEqual([...revisit.getState().owned], ["petalSail"]);
  assert.equal(revisit.getState().latest, null);
});

test("leaving clears the previous result while an in-flight catch can still finish", () => {
  const { game, souvenirs } = villageVisit();
  const { setLaunchPosition, launch, advance, reset } = game.getState();
  setLaunchPosition(0.4);
  assert.equal(launch(0), true);
  setLaunchPosition(null);
  advance(60000);
  assert.equal(game.getState().run, null);
  assert.equal(game.getState().result, null);
  assert.equal(game.getState().lastRun, null);
  assert.deepEqual([...souvenirs.getState().owned], ["petalSail"]);
  setLaunchPosition(0.6);
  assert.equal(launch(60000), true);
  advance(60000 + PETAL_FLIGHT_MS);
  assert.equal(game.getState().result, "long");
  setLaunchPosition(null);
  assert.equal(game.getState().result, null);
  setLaunchPosition(0.4);
  launch(70000);
  reset();
  advance(80000);
  assert.equal(game.getState().run, null);
  assert.equal(game.getState().launchPosition, null);
});

test("the caught hull settles inside the receiver until the next launch", () => {
  let now = 0, frame;
  const { game } = villageVisit();
  const course = loadSource("src/constants/world/petalLanding.ts");
  const player = { ...course.PETAL_LANDING_CENTER };
  const { PetalLanding } = loadSource("src/components/world/PetalLanding.tsx", {
    react: { useEffect() {}, useMemo: fn => fn(), useRef: current => ({ current }) },
    "@react-three/fiber": { useFrame: fn => { frame = fn; } },
    "@/stores/petalBoatStore": { usePetalBoatStore: game },
    "@/runtime/worldFrameState": { worldFrameState: { player } },
  }, { performance: { now: () => now } });
  const [, basket, petals, boat, wake] = PetalLanding({ isNight: true }).props.children;
  basket.props.ref.current = new Mesh();
  petals.props.ref.current = new InstancedMesh(undefined, undefined, 5);
  const hull = boat.props.ref.current = new Group();
  wake.props.ref.current = new Mesh();
  wake.props.children[1].props.ref.current = new MeshBasicMaterial();
  frame({}, 0);
  assert.equal(game.getState().launch(weakCurrentAt), true);
  now = weakCurrentAt + PETAL_FLIGHT_MS + 10000;
  frame({}, 0.016);
  assert.equal(game.getState().result, "caught");
  const target = course.petalCoursePoint(PETAL_TARGET_POSITION, 1);
  assert.equal(hull.position.x, target.x);
  assert.equal(hull.position.z, target.z);
  assert.ok(hull.visible && hull.scale.x > 0);
  assert.equal(wake.props.ref.current.visible, false);
  assert.equal(game.getState().launch(now), true);
  frame({}, 0.016);
  const start = course.petalCoursePoint(game.getState().launchPosition, 0);
  assert.equal(hull.position.x, start.x);
  assert.equal(hull.position.z, start.z);
});
