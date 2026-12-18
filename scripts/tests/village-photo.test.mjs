import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three-stdlib";
import { loadSource } from "./helpers/load-source.mjs";

test("both photo views frame their landmark on portrait and landscape, and release the visitor camera", () => {
  const { framePhoto } = loadSource("src/components/world/PhotoCamera.tsx");
  const { RIVER_BENCH } = loadSource("src/constants/world/riverWalk.ts");
  const { BRIDGES } = loadSource("src/constants/world/index.ts");
  const { PHOTO_VIEWS } = loadSource("src/constants/world/photoViews.ts");
  assert.deepEqual(Object.keys(PHOTO_VIEWS), ["bench", "bridge"]);
  for (const aspect of [390 / 844, 16 / 9]) {
    const camera = new PerspectiveCamera(48, aspect, 0.1, 500);
    camera.position.set(-9, 9, 33);
    const controls = new OrbitControls(camera);
    controls.target.set(-25, 1.1, 32);
    controls.update();
    const position = camera.position.clone(), quaternion = camera.quaternion.clone();
    const target = controls.target.clone();
    for (const [view, landmark] of [["bench", RIVER_BENCH], ["bridge", BRIDGES[0]]]) {
      const restore = framePhoto(camera, controls, view);
      assert.equal(controls.enabled, false);
      const ndc = new Vector3(landmark.x, 1, landmark.z).project(camera);
      assert(Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)) < 1);
      restore();
      assert(camera.position.equals(position));
      assert(camera.quaternion.equals(quaternion));
      assert(controls.target.equals(target));
      assert.equal(controls.enabled, true);
    }
  }
});

test("photo mode switches views, suppresses HUD and clears stale shutter state on exit", () => {
  const { usePhotoStore: store, photoActive } = loadSource("src/stores/photoStore.ts");
  const state = store.getState;
  assert.equal(photoActive(state()), false);
  state().select("bench");
  assert.equal(photoActive(state()), true);
  store.setState({ capture: () => {}, waving: true });
  state().select("bridge");
  assert.equal(state().view, "bridge");
  assert.equal(state().capture, null);
  store.setState({ waving: true, capture: () => {} });
  state().select(null);
  assert.equal(photoActive(state()), false);
  assert.equal(state().waving, false);
  assert.equal(state().capture, null);
});

test("the wave occurs during Remi's existing stop and is photographable in the bench view", () => {
  const { residentScene } = loadSource("src/domain/residents.ts");
  const { PLAYER_ANIM } = loadSource("src/constants/playerAnimations.ts");
  const remi = residentScene("remi", 65_000);
  assert.equal(remi.action, PLAYER_ANIM.WAVE);
  assert.equal(residentScene("remi", 63_000).action, PLAYER_ANIM.IDLE);
  assert.equal(residentScene("remi", 67_000).action, PLAYER_ANIM.IDLE);
  const { framePhoto } = loadSource("src/components/world/PhotoCamera.tsx");
  const camera = new PerspectiveCamera(50, 390 / 844);
  framePhoto(camera, new OrbitControls(camera), "bench");
  const head = new Vector3(remi.x, 2, remi.z).project(camera);
  assert(Math.max(Math.abs(head.x), Math.abs(head.y), Math.abs(head.z)) < 1);
});

test("PNG reads synchronously after render, once, and cancels on exit or context loss", async () => {
  let afterRender;
  const { capturePhoto } = loadSource("src/components/world/PhotoCamera.tsx", {
    "@react-three/fiber": { addAfterEffect(fn) { afterRender = fn; return () => { afterRender = null; }; } },
  });
  const blob = new Blob(["photo"], { type: "image/png" });
  let lost = false, reads = 0;
  const gl = { getContext: () => ({ isContextLost: () => lost }), domElement: {
    toBlob(callback, format) { reads++; assert.equal(format, blob.type); callback(blob); },
  } };
  const controller = new AbortController();
  const result = capturePhoto(gl, controller.signal);
  assert.equal(reads, 0);
  afterRender();
  assert.equal(reads, 1);
  assert.equal(afterRender, null);
  assert.equal(await result, blob);
  lost = true;
  const unavailable = capturePhoto(gl, controller.signal);
  afterRender();
  await assert.rejects(unavailable, /context lost/);
  const cancelled = capturePhoto(gl, controller.signal);
  controller.abort();
  assert.equal(afterRender, null);
  await assert.rejects(cancelled, { name: "AbortError" });
  assert.equal(reads, 1);
});

test("desktop download uses a portable PNG filename and mobile sharing checks the exact file", () => {
  const link = { click() { this.clicked = true; }, remove() { this.removed = true; } };
  let cleanup, revoked;
  const nav = {};
  const { photoFilename, downloadPhoto, canSharePhoto } = loadSource("src/lib/villagePhoto.ts", {}, {
    navigator: nav, setTimeout: fn => { cleanup = fn; },
    document: { body: { append() {} }, createElement: () => link },
    URL: { createObjectURL: () => "blob:photo", revokeObjectURL: url => { revoked = url; } },
  });
  const name = photoFilename("bridge", new Date("2026-12-10T07:01:02.345Z"));
  assert.equal(name, "repa-village-bridge-2026-12-10T07-01-02-345Z.png");
  const file = new File(["photo"], name, { type: "image/png" });
  downloadPhoto(file);
  assert.equal(link.download, name);
  assert(link.clicked && link.removed);
  cleanup();
  assert.equal(revoked, link.href);
  assert.equal(canSharePhoto(file), false);
  nav.share = () => {};
  nav.canShare = data => data.files[0] === file;
  assert.equal(canSharePhoto(file), true);
  nav.canShare = () => { throw new Error(); };
  assert.equal(canSharePhoto(file), false);
});

test("entering and leaving the photo dialog toggles chat, village HUD and world input together", () => {
  let view = null;
  const noop = () => {};
  const react = {
    useState: initial => [initial, noop], useCallback: fn => fn, useEffect: noop,
  };
  const { default: Home } = loadSource("src/components/VillageGame.tsx", {
    react, "next/dynamic": () => function Dynamic() {}, "@react-three/drei": {}, "framer-motion": {},
    "@/components/ui/WindChimePanel": {},
    "@/stores/placeStore": { usePlaceStore: select => select({ placeId: "village", sailing: false }) },
    "@/stores/windChimeStore": { useWindChimeStore: () => false },
    "@/components/ui/PhotoControls": { PhotoControls: "photo-dialog" },
    "@/components/ui/WorldFallback": {}, "@/components/ui/NicknameOverlay": {},
    "@/components/ui/GraphicsSettings": {}, "@/components/ui/VillageHeader": {}, "@/components/ui/LoadingScreen": {},
    "@/lib/audio": {}, "@/stores/photoStore": { usePhotoStore: select => select({ view }) },
    "@/hooks/useVillageSession": { useVillageSession: () => ({ worldSession: {}, capabilities: { canChat: true } }) },
    "@/hooks/useGuestbook": { useGuestbook: () => ({}) }, "@/stores/guestbookStore": { useGuestbookStore: () => false },
    "@/hooks/useVillageInputHints": { useVillageInputHints: noop }, "@/hooks/useViewportHeight": { useViewportHeight: noop },
    "@/hooks/useVillageEntryProgress": { useVillageEntryProgress: noop }, "@/hooks/useDayNightCycle": { useDayNightCycle: noop },
  });
  const root = Home().props.children;
  const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes)
    : tree?.props ? [tree, ...nodes(tree.props.children)] : [];
  for (view of [null, "bench", "bridge", null]) {
    const elements = nodes(root.type(root.props));
    assert.equal(elements.some(e => e.type === "photo-dialog"), view !== null);
    assert.equal(elements.some(e => "onSendMessage" in e.props), view === null);
    assert.equal(elements.some(e => "onlineCount" in e.props), view === null);
    if (view !== null) assert.equal(elements.find(e => "inputLocked" in e.props).props.inputLocked, true);
  }
});
