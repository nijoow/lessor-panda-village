import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

test("cached shadows use medium's 30 Hz slots and retain changes between slots", () => {
  const refs = [];
  let hook, frame, quality = "medium";
  const player = { x: 0, y: 0, z: 0, ry: 0, emoting: false };
  const shadows = { revision: 0, animationUntil: 0 };
  const { DayNightCycle } = loadSource("src/components/Scene.tsx", {
    react: {
      useRef: initial => refs[hook++] ??= { current: initial },
      useMemo: create => create(),
    },
    "@react-three/fiber": { useFrame: callback => { frame = callback; } },
    "@react-three/drei": {}, "@react-three/postprocessing": {},
    "./world/ValleyHorizon": {}, "@/hooks/useGraphicsMonitor": {}, "@/hooks/useWorldShadowSignals": {},
    "@/runtime/worldFrameState": { worldFrameState: { player, shadows } },
    "@/stores/graphicsStore": { useGraphicsStore: select => select({ quality }) },
  });
  const render = (isNight = false) => {
    hook = 0;
    DayNightCycle({ isNight });
  };
  const clock = { elapsedTime: 0 }, shadowMap = { autoUpdate: true, needsUpdate: false };
  const draw = (time, delta = 1 / 120) => {
    clock.elapsedTime = time;
    shadowMap.needsUpdate = false;
    frame({ gl: { shadowMap }, clock }, delta);
    return shadowMap.needsUpdate;
  };
  render();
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
