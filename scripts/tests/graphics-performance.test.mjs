import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "./helpers/load-source.mjs";

test("slow visible frames report render counters and samples start fresh after a hidden tab", () => {
  const { useGraphicsStore: store } = loadSource("src/stores/graphicsStore.ts");
  store.getState().setMode("low");
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const window = {};
  const cleaners = [];
  const info = {
    autoReset: true, render: { calls: 0, triangles: 0 }, memory: { geometries: 15, textures: 9 },
    reset() { this.render.calls = this.render.triangles = 0; },
  };
  const scene = { gl: { domElement: { width: 1440, height: 900 }, info } };
  let onFrame;
  const { useGraphicsMonitor } = loadSource("src/hooks/useGraphicsMonitor.ts", {
    react: {
      useEffect: effect => cleaners.push(effect()),
      useRef: current => ({ current }),
      useCallback: callback => callback,
    },
    "@react-three/fiber": {
      useThree: selector => selector({ get: () => scene }),
      useFrame: callback => { onFrame = callback; },
    },
    "@/stores/graphicsStore": {
      useGraphicsStore: Object.assign(selector => selector(store.getState()), store),
    },
  }, { window, document });
  useGraphicsMonitor();
  function render(delta) {
    info.render.calls = 37;
    info.render.triangles = 48000;
    onFrame(scene, delta);
  }
  for (let i = 0; i < 20; i++) render(0.8);
  const slow = store.getState().metrics;
  assert.equal(slow.fps, 1.25);
  assert.equal(slow.p95FrameMs, 800);
  assert.equal(slow.drawCalls, 37);
  assert.equal(slow.triangles, 48000);
  assert.equal(slow.width, 1440);
  document.visibilityState = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(store.getState().metrics.samples, 0);
  document.visibilityState = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  render(120);
  for (let i = 0; i < 5; i++) render(0.25);
  assert.equal(store.getState().metrics.samples, 0, "time away cannot finish warmup");
  for (let i = 0; i < 20; i++) render(0.25);
  assert.equal(store.getState().metrics.fps, 4);
  assert.equal(store.getState().metrics.p95FrameMs, 250);
  cleaners.reverse().forEach(clean => clean?.());
  assert.equal(store.getState().metrics.samples, 0);
  assert.equal(info.autoReset, true);
});

test("the performance control is closed initially and displays measured values only after sampling", () => {
  let expanded = false;
  const { useGraphicsStore: store } = loadSource("src/stores/graphicsStore.ts");
  const { GraphicsSettings } = loadSource("src/components/ui/GraphicsSettings.tsx", {
    react: { useState: () => [expanded, update => { expanded = update(expanded); }] },
    "@/stores/graphicsStore": { useGraphicsStore: selector => selector(store.getState()) },
  });
  const toggle = () => GraphicsSettings().props.children.find(child => child.type === "button").props.onClick();
  const html = () => renderToStaticMarkup(GraphicsSettings());
  assert.match(html(), /aria-expanded="false"/);
  assert.doesNotMatch(html(), /측정 중|드로콜/);
  toggle();
  assert.match(html(), /측정 중/);
  assert.doesNotMatch(html(), /드로콜/);
  store.getState().reportMetrics({
    ...store.getState().metrics, samples: 10, fps: 12.5, frameMs: 80, p95FrameMs: 95, drawCalls: 47,
  });
  assert.match(html(), /FPS<\/dt><dd>12\.5/);
  assert.match(html(), /드로콜<\/dt><dd>47/);
  toggle();
  assert.doesNotMatch(html(), /드로콜/);
});

test("a lost context pauses the mounted world and restores its render targets at the chosen quality", () => {
  const canvas = new EventTarget();
  let contextLost = false, attributes = { alpha: true }, unavailable = false;
  let quality = "medium", generation = 0, effectIndex = 0;
  const effects = [], pausedAt = { current: null };
  const clock = { elapsedTime: 72 };
  const gl = { domElement: canvas, shadowMap: {}, autoClear: false,
    getContext: () => ({ isContextLost: () => contextLost, getContextAttributes: () => attributes }) };
  const get = () => ({ gl, clock });
  const changed = lost => { unavailable = lost; };
  const { Scene } = loadSource("src/components/Scene.tsx", {
    react: {
      useRef: () => pausedAt,
      useState: () => [generation, update => { generation = update(generation); }],
      useLayoutEffect: (setup, deps) => {
        const i = effectIndex++, previous = effects[i];
        if (previous && deps.every((d, k) => d === previous.deps[k])) return;
        previous?.cleanup?.();
        effects[i] = { cleanup: setup(), deps };
      },
    },
    "@react-three/fiber": { Canvas: "canvas", useThree: select => select({ get }) },
    "@react-three/drei": {}, "@react-three/postprocessing": { EffectComposer: "composer" },
    "./world/ValleyHorizon": {}, "@/hooks/useGraphicsMonitor": { useGraphicsMonitor() {} },
    "@/hooks/useWorldShadowSignals": { useWorldShadowSignals() {} },
    "@/stores/graphicsStore": { useGraphicsStore: select => select({ quality, dpr: 1 }) },
  });
  function render() {
    effectIndex = 0;
    const canvasTree = Scene({ children: "world", isNight: false, contextLost: unavailable, onContextLostChange: changed });
    const runtime = canvasTree.props.children[0];
    assert.ok(canvasTree.props.children.some(child => child?.props?.children === "world"));
    return { loop: canvasTree.props.frameloop, effects: runtime.type(runtime.props)?.props.children };
  }

  const first = render();
  assert.equal(first.loop, "always");
  assert.equal(first.effects[1].type, "composer");
  assert.equal(first.effects[1].props.multisampling, 0);

  // A quality update or fast refresh can precede delivery of the native event.
  attributes = null;
  quality = "high";
  assert.equal(render().effects, undefined);
  contextLost = true;
  const loss = new Event("webglcontextlost", { cancelable: true });
  canvas.dispatchEvent(loss);
  assert.ok(loss.defaultPrevented);
  assert.equal(render().loop, "never");
  assert.equal(render().effects, undefined);

  contextLost = false;
  attributes = { alpha: true };
  clock.elapsedTime = 0;
  gl.shadowMap.needsUpdate = false;
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  const restored = render();
  assert.equal(restored.loop, "always");
  assert.notEqual(first.effects[0].key, restored.effects[0].key, "rebake the one-shot environment");
  assert.notEqual(first.effects[1].key, restored.effects[1].key);
  assert.equal(restored.effects[1].props.multisampling, 2);
  assert.equal(gl.shadowMap.needsUpdate, true);
  assert.equal(clock.elapsedTime, 72);
  quality = "low";
  assert.equal(render().effects[1], false);
  assert.equal(gl.autoClear, true);
  effects.forEach(effect => effect.cleanup?.());
  canvas.dispatchEvent(new Event("webglcontextlost"));
  assert.equal(unavailable, false);
});
