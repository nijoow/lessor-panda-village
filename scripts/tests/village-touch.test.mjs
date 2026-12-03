import assert from "node:assert/strict";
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
    let open;
    const { Minimap } = loadSource("src/components/ui/Minimap.tsx", {
      react: {
        useEffect() {}, useRef: current => ({ current }),
        useState(initial) { open = initial(); return [open, next => { open = next; }]; },
      },
      "@/stores/moveTargetStore": { useMoveTargetStore: () => () => {} },
    }, { window: { matchMedia: () => ({ matches: narrow }), localStorage } });
    const toggle = Minimap().props.children[0].props;
    assert.equal(toggle["aria-expanded"], open);
    return { isOpen: () => open, toggle: toggle.onClick };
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
