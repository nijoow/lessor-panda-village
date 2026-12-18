import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Group, PerspectiveCamera, Texture, Vector3 } from "three";
import { OrbitControls } from "three-stdlib";
import { loadSource } from "./helpers/load-source.mjs";

test("a tap or right click moves while a camera drag, pinch or cancelled touch leaves the target alone", () => {
  const moves = [];
  const { Ground } = loadSource("src/components/world/Ground.tsx", {
    react: { useEffect() {}, useMemo: fn => fn(), useRef: current => ({ current }), useState: value => [value, () => {}] },
    "@react-three/drei": { useTexture: urls => Array.isArray(urls) ? urls.map(() => new Texture()) : new Texture() },
    "@/stores/moveTargetStore": { useMoveTargetStore: select => select({ requestMove: (x, z) => moves.push([x, z]) }) },
  }, {
    document: { createElement: () => ({ getContext: () => ({ fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }) }) }) },
  });
  const tap = { pointerId: 1, isPrimary: true, pointerType: "touch", button: 0, clientX: 42, clientY: 111, point: new Vector3(-33, 0, 28) };
  const events = locked => Ground({ disableClick: locked }).props.children.find(el => el?.props?.onPointerDown).props;
  const surface = events(false);
  surface.onPointerDown(tap);
  surface.onPointerUp(tap);
  assert.deepEqual(moves, [[-33, 28]]);

  surface.onPointerDown(tap);
  surface.onPointerMove({ ...tap, clientX: 60 });
  surface.onPointerUp(tap); // dragged back to the start
  surface.onPointerDown(tap);
  surface.onPointerDown({ ...tap, isPrimary: false, pointerId: 2 });
  surface.onPointerUp(tap);
  surface.onPointerDown(tap);
  surface.onPointerCancel();
  surface.onPointerUp(tap);
  for (const button of [0, 2]) {
    const mouse = { ...tap, pointerType: "mouse", button, point: new Vector3(-25, 0, 33) };
    surface.onPointerDown(mouse);
    surface.onPointerUp(mouse);
  }
  const locked = events(true);
  locked.onPointerDown(tap);
  locked.onPointerUp(tap);
  assert.deepEqual(moves, [[-33, 28], [-25, 33]]);
});

test("camera follow preserves the visitor's chosen angle and distance after movement", () => {
  let tick;
  const { useFollowPlayer: follow } = loadSource("src/hooks/useFollowPlayer.ts", {
    react: { useRef: current => ({ current }) },
    "@react-three/fiber": { useFrame: callback => { tick = callback; } },
    "three-stdlib": { OrbitControls },
  });
  const camera = new PerspectiveCamera(50, 390 / 844);
  camera.position.set(27, 8.5, -8);
  const controls = new OrbitControls(camera);
  const visitor = new Group();
  visitor.position.set(-23, 0, 29);
  follow({ current: visitor }, 1.1);
  const state = { camera, controls };
  tick(state, 1 / 60);
  assert(controls.target.distanceTo(new Vector3(-23, 1.1, 29)) < 1e-6);
  controls.setAzimuthalAngle(-1.3);
  controls.update();
  const angle = controls.getAzimuthalAngle();
  const distance = controls.getDistance();
  visitor.position.x -= 4;
  for (let i = 0; i < 180; i++) { tick(state, 1 / 60); controls.update(); }
  assert(controls.target.distanceTo(new Vector3(-27, 1.1, 29)) < 1e-5);
  assert(Math.abs(controls.getAzimuthalAngle() - angle) < 1e-5);
  assert(Math.abs(controls.getDistance() - distance) < 1e-5);
});

test("the petal camera frames both banks, restores the walk view and yields to a drag", () => {
  const camera = new PerspectiveCamera(50, 390 / 844);
  const controls = new OrbitControls(camera);
  let launchPosition = null;
  let cleanup;
  const { usePetalLandingCamera } = loadSource("src/hooks/usePetalLandingCamera.ts", {
    react: { useRef: current => ({ current }), useEffect: effect => { cleanup = effect(); } },
    "@react-three/fiber": { useThree: select => select({ controls }) },
    "three-stdlib": { OrbitControls },
    "@/stores/petalBoatStore": { usePetalBoatStore: { getState: () => ({ launchPosition }) } },
  });
  const update = usePetalLandingCamera();
  const player = new Vector3(-29.6, 1.1, 21.9);
  const original = new Vector3(27, 8.5, -8);
  controls.target.copy(player);
  camera.position.copy(player).add(original);
  const settle = () => {
    const focus = player.clone();
    update(focus, camera.position, controls, true, 1);
    camera.position.add(focus).sub(controls.target);
    controls.target.copy(focus);
    controls.update();
  };
  launchPosition = 0.5;
  settle();
  assert.ok(controls.target.x < player.x - 2);
  assert.ok(camera.position.z < controls.target.z - 10);
  launchPosition = null;
  settle();
  assert.ok(controls.target.distanceTo(player) < 0.001);
  assert.ok(camera.position.clone().sub(controls.target).distanceTo(original) < 0.001);

  launchPosition = 0.5;
  settle();
  controls.dispatchEvent({ type: "start" });
  const manual = new Vector3(-8, 10, 13);
  camera.position.copy(controls.target).add(manual);
  controls.dispatchEvent({ type: "end" });
  launchPosition = null;
  settle();
  assert.ok(camera.position.clone().sub(controls.target).distanceTo(manual) < 0.001);
  cleanup();
});

test("visual viewport keyboard resize changes HUD height and pinch zoom does not shrink it", () => {
  const viewport = Object.assign(new EventTarget(), { height: 844, scale: 1 });
  const win = Object.assign(new EventTarget(), { innerHeight: 844, visualViewport: viewport });
  const css = new Map();
  let cleanup;
  const { useViewportHeight: mount } = loadSource("src/hooks/useViewportHeight.ts", {
    react: { useEffect: effect => { cleanup = effect(); } },
  }, { window: win, document: { documentElement: { style: { setProperty: (key, value) => css.set(key, value) } } } });
  mount();
  assert.equal(Number.parseFloat(css.get("--vh")), 8.44);
  viewport.height = 414;
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(Number.parseFloat(css.get("--vh")), 4.14);
  viewport.scale = 1.5;
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(Number.parseFloat(css.get("--vh")), 8.44);
  cleanup();
  viewport.scale = 1;
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(Number.parseFloat(css.get("--vh")), 8.44);
});

test("the map starts folded on a phone and restores the visitor's explicit choice", () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const unavailable = { getItem() { throw Error("storage disabled"); }, setItem() { throw Error("storage disabled"); } };
  function mount(narrow, localStorage = storage) {
    const states = [];
    const { Minimap } = loadSource("src/components/ui/Minimap.tsx", {
      react: {
        useEffect() {}, useRef: current => ({ current }),
        useState(initial) {
          const idx = states.length;
          states.push(typeof initial === "function" ? initial() : initial);
          return [states[idx], next => { states[idx] = typeof next === "function" ? next(states[idx]) : next; }];
        },
      },
      "@/stores/moveTargetStore": { useMoveTargetStore: () => () => {} },
    }, { window: { matchMedia: () => ({ matches: narrow }), localStorage } });
    const toggle = Minimap().props.children[0].props;
    assert.equal(toggle["aria-expanded"], states[0]);
    return { isOpen: () => states[0], toggle: toggle.onClick };
  }
  assert.equal(mount(false).isOpen(), true);
  const phone = mount(true);
  assert.equal(phone.isOpen(), false);
  phone.toggle();
  assert.equal(mount(true).isOpen(), true);
  mount(false).toggle();
  assert.equal(mount(false).isOpen(), false);
  const privatePhone = mount(true, unavailable);
  privatePhone.toggle();
  assert.equal(privatePhone.isOpen(), true);
});

test("hybrid controls follow the last game input and ignore the chat keyboard", () => {
  const handlers = new Map();
  const dataset = {};
  const win = {
    addEventListener(type, fn) { handlers.set(type, fn); },
    removeEventListener(type, fn) { if (handlers.get(type) === fn) handlers.delete(type); },
  };
  class Field { closest() { return this; } }
  let cleanup;
  const { useVillageInputHints } = loadSource("src/hooks/useVillageInputHints.ts", {
    react: { useEffect: effect => { cleanup = effect(); } },
  }, { window: win, document: { documentElement: { dataset } }, Element: Field });
  useVillageInputHints(false);
  assert.equal(handlers.size, 0);
  useVillageInputHints(true);
  const key = handlers.get("keydown");
  const pointer = handlers.get("pointerdown");
  pointer({ pointerType: "touch" });
  key({ code: "Enter", target: new Field() });
  key({ code: "KeyW", isComposing: true });
  key({ code: "Unidentified" });
  assert.equal(dataset.villageInput, "touch");
  key({ code: "KeyW" });
  assert.equal(dataset.villageInput, "keys");
  pointer({ pointerType: "pen" });
  assert.equal(dataset.villageInput, "touch");
  pointer({ pointerType: "mouse" });
  assert.equal(dataset.villageInput, "keys");
  cleanup();
  assert.equal(dataset.villageInput, undefined);
  assert.equal(handlers.size, 0);
});

test("compact layout keeps action keycaps hidden even after a hybrid keyboard event", () => {
  const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /@media \(max-width: 650px\)\s*\{\s*:root \.mouse-guide\s*\{\s*display: none;/);
});

test("the summit pause frames both bridge ends in portrait and landscape and yields to orbit input", () => {
  const { WIND_SUMMIT, windHillHeight } = loadSource("src/constants/world/windPass.ts");
  const { BRIDGES } = loadSource("src/constants/world/index.ts");
  for (const [width, height, fov] of [[390, 844, 50], [1280, 720, 43]]) {
    const camera = new PerspectiveCamera(fov, width / height);
    const controls = new OrbitControls(camera);
    const visitor = new Group();
    visitor.position.set(WIND_SUMMIT.x, windHillHeight(WIND_SUMMIT.x, WIND_SUMMIT.z), WIND_SUMMIT.z);
    controls.target.copy(visitor.position);
    controls.target.y += 1.1;
    camera.position.copy(controls.target).add(new Vector3(20, 8, -5));
    let tick;
    const { useSummitView: bindSummitView } = loadSource("src/hooks/useSummitView.ts", {
      react: { useEffect: fn => fn(), useRef: current => ({ current }) },
      "@react-three/fiber": { useFrame: fn => { tick = fn; }, useThree: fn => fn({ controls }) },
      "three-stdlib": { OrbitControls },
    });
    bindSummitView({ current: visitor });
    for (let frame = 0; frame < 180; frame++) tick({ camera }, 1 / 60);
    camera.updateMatrixWorld();
    const bridge = BRIDGES[0];
    for (const end of [-1, 1]) {
      const clip = new Vector3(bridge.x + end * bridge.length / 2, 0.13, bridge.z).project(camera);
      assert.ok(Math.abs(clip.x) < 0.9 && Math.abs(clip.y) < 0.9 && Math.abs(clip.z) < 1);
    }
    controls.dispatchEvent({ type: "start" });
    controls.setAzimuthalAngle(0.8);
    controls.dispatchEvent({ type: "end" });
    const chosen = camera.position.clone();
    for (let frame = 0; frame < 60; frame++) tick({ camera }, 1 / 60);
    assert.ok(camera.position.distanceTo(chosen) < 1e-6);
  }
});
