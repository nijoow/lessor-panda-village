import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

test("the village releases its sky and retains shadow changes between 30 Hz slots", () => {
  const refs = [];
  let layout;
  let hook, frame, quality = "medium";
  const player = { x: 0, y: 0, z: 0, ry: 0, emoting: false };
  const shadows = { revision: 0, animationUntil: 0 };
  const { DayNightCycle } = loadSource("src/components/Scene.tsx", {
    react: {
      useRef: initial => refs[hook++] ??= { current: initial },
      useMemo: create => create(),
      useLayoutEffect: effect => { layout = effect; },
    },
    "@react-three/fiber": { useFrame: callback => { frame = callback; } },
    "@react-three/drei": { Sky: "sky" }, "@react-three/postprocessing": {},
    "./world/ValleyHorizon": {}, "@/hooks/useGraphicsMonitor": {}, "@/hooks/useWorldShadowSignals": {},
    "@/runtime/worldFrameState": { worldFrameState: { player, shadows } },
    "@/stores/graphicsStore": { useGraphicsStore: select => select({ quality }) },
  });
  const render = (isNight = false) => {
    hook = 0;
    return DayNightCycle({ isNight });
  };
  const clock = { elapsedTime: 0 }, shadowMap = { autoUpdate: true, needsUpdate: false };
  const draw = (time, delta = 1 / 120) => {
    clock.elapsedTime = time;
    shadowMap.needsUpdate = false;
    frame({ gl: { shadowMap }, clock }, delta);
    return shadowMap.needsUpdate;
  };
  const scene = render();
  const sky = scene.props.children.find(child => child?.type === "sky");
  const disposed = [];
  sky.props.ref.current = {
    geometry: { dispose: () => disposed.push("geometry") },
    material: { dispose: () => disposed.push("material") },
  };
  const cleanup = layout();
  sky.props.ref.current = null;
  cleanup();
  assert.deepEqual(disposed, ["geometry", "material"]);
  assert.equal(draw(0), true);
  assert.equal(shadowMap.autoUpdate, false);
  shadows.revision++;
  assert.equal(draw(0.01), false);
  assert.equal(draw(1 / 30), true);
  assert.equal(draw(0.1), false);
  for (const [start, hz] of [[1, 60], [2, 75], [3, 144]]) {
    let count = 0;
    for (let i = 0; i < hz; i++) {
      player.x += 0.05;
      if (draw(start + i / hz, 1 / hz)) count++;
    }
    assert.equal(count, 30, hz + " Hz display");
  }
  player.emoting = true;
  assert.equal(Array.from({ length: 120 }, (_, i) => draw(4 + i / 120)).filter(Boolean).length, 30);
  player.emoting = false;
  assert.equal(draw(5), true, "settle the final pose");
  assert.equal(draw(5.1), false);
  render(true);
  assert.equal(draw(5.2), true, "sun transition refreshes even while idle");
  quality = "high";
  render(true);
  assert.equal(Array.from({ length: 8 }, (_, i) => draw(6 + i / 120)).filter(Boolean).length, 8);
  quality = "low";
  render(true);
  shadows.revision++;
  player.emoting = true;
  assert.equal(draw(7), false);
});
