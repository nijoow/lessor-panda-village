import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { loadSource } from "./helpers/load-source.mjs";

test("scenery refreshes after accumulated movement, camera rotation, or fog changes", () => {
  const { CullingCheckpoint } = loadSource("src/lib/rendering/culling.ts", { three: THREE });
  const checkpoint = new CullingCheckpoint();
  const camera = new THREE.PerspectiveCamera();
  assert.equal(checkpoint.needsUpdate(camera, 100), true);
  checkpoint.capture(camera, 100);
  assert.equal(checkpoint.needsUpdate(camera, 100), false);
  camera.position.x = 1;
  assert.equal(checkpoint.needsUpdate(camera, 100), false);
  camera.position.x = 2;
  assert.equal(checkpoint.needsUpdate(camera, 100), true);
  checkpoint.capture(camera, 100);
  camera.rotation.y = 0.005;
  assert.equal(checkpoint.needsUpdate(camera, 100), false);
  camera.rotation.y = 0.02;
  assert.equal(checkpoint.needsUpdate(camera, 100), true);
  checkpoint.capture(camera, 100);
  assert.equal(checkpoint.needsUpdate(camera, 100.49), false);
  assert.equal(checkpoint.needsUpdate(camera, 100.5), true);
});

test("frustum compaction retains an oblique crown edge through subthreshold camera movement", () => {
  const { CullingCheckpoint } = loadSource("src/lib/rendering/culling.ts", { three: THREE });
  const camera = new THREE.PerspectiveCamera(50, 1.4, .1, 200);
  camera.rotation.set(-.22, 1.12, .03);
  camera.updateMatrixWorld();
  const checkpoint = new CullingCheckpoint();
  checkpoint.capture(camera, 100, true);

  const makeFrustum = () => new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const rightPlane = makeFrustum().planes[0];
  const edge = new THREE.Vector3(1, .2, .998).unproject(camera);
  const crown = new THREE.Sphere(edge.clone().addScaledVector(rightPlane.normal, -1.3), 2);
  assert.equal(makeFrustum().containsPoint(crown.center), false);
  assert.equal(checkpoint.includesSphere(crown), true);
  const justOutside = new THREE.Sphere(edge.clone().addScaledVector(rightPlane.normal, -1.6), .1);
  assert.equal(makeFrustum().intersectsSphere(justOutside), false);
  assert.equal(checkpoint.includesSphere(justOutside), true);
  camera.position.addScaledVector(rightPlane.normal, -1.65);
  camera.rotateY(-.005);
  camera.updateMatrixWorld();
  assert.equal(checkpoint.needsUpdate(camera, 100, true), false);
  assert.equal(makeFrustum().intersectsSphere(justOutside), true);
});

test("static batches refresh on resize, rotation and shadow enablement without camera movement", () => {
  const camera = new THREE.PerspectiveCamera(50, .5, .1, 100);
  const state = { camera, scene: new THREE.Scene(), gl: { shadowMap: { enabled: false } } };
  const layouts = [], frames = [];
  let shadowUpdates = 0;
  const { CulledInstances } = loadSource("src/components/world/environment/CulledInstances.tsx", {
    three: THREE,
    react: { useMemo: f => f(), useRef: value => ({ current: value }), useCallback: f => f,
      useLayoutEffect: f => layouts.push(f) },
    "@react-three/fiber": { useThree: () => state, useFrame: f => frames.push(f) },
    "@/runtime/worldFrameState": { worldFrameState: { invalidateShadows() { shadowUpdates++; } } },
  });
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial();
  const records = [[0,-16], [14,-18], [0,14]].map(([x,z]) => ({
    x, z, matrix: new THREE.Matrix4().makeTranslation(x, 0, z),
  }));
  function batch(castShadow) {
    const node = CulledInstances({ name: "test", records, geometry, material, castShadow });
    const mesh = new THREE.InstancedMesh(geometry, material, records.length);
    node.props.ref.current = mesh;
    return mesh;
  }
  const caster = batch(true), grass = batch(false);
  layouts.forEach(f => f());
  const tick = () => frames.forEach(f => f(state));
  assert.deepEqual([caster.count, grass.count, shadowUpdates], [1, 1, 0]);
  camera.aspect = 2.3;
  camera.updateProjectionMatrix();
  tick();
  assert.deepEqual([caster.count, grass.count, shadowUpdates], [2, 2, 0]);
  state.gl.shadowMap.enabled = true;
  tick();
  assert.deepEqual([caster.count, grass.count, shadowUpdates], [3, 2, 1], "restore the rear caster immediately");
  camera.rotateY(Math.PI);
  tick();
  assert.deepEqual([caster.count, grass.count, shadowUpdates], [3, 1, 1], "rotating does not dirty a stable caster list");
  state.gl.shadowMap.enabled = false;
  tick();
  assert.deepEqual([caster.count, grass.count, shadowUpdates], [1, 1, 1]);
  geometry.dispose();
  material.dispose();
});

test("nickname entry trims edges and counts Unicode code points without truncating submissions", () => {
  const { parseNickname, MAX_NICKNAME_LENGTH } = loadSource("src/domain/world.ts");
  assert.equal(parseNickname("  밤톨 판다  "), "밤톨 판다");
  assert.equal(parseNickname(" \n\t "), null);
  assert.equal(parseNickname("🐼".repeat(MAX_NICKNAME_LENGTH)), "🐼".repeat(MAX_NICKNAME_LENGTH));
  assert.equal(parseNickname("🐼".repeat(MAX_NICKNAME_LENGTH + 1)), null);
});

test("saved graphics settings restore quality while invalid or blocked storage retains it", () => {
  let saved = "high";
  let blocked = false;
  const { useGraphicsStore } = loadSource("src/stores/graphicsStore.ts", {}, {
    localStorage: {
      getItem(key) {
        assert.equal(key, "panda-graphics-v1");
        if (blocked) throw new Error("storage blocked");
        return saved;
      },
      setItem(key, value) {
        assert.equal(key, "panda-graphics-v1");
        if (blocked) throw new Error("storage blocked");
        saved = value;
      },
    },
  });
  const state = () => useGraphicsStore.getState();
  state().restoreMode();
  assert.equal(state().mode, "high");
  assert.equal(state().quality, "high");
  assert.equal(state().dpr, 1.5);
  for (const invalid of [null, "", "ultra", "toString", "__proto__"]) {
    saved = invalid;
    state().restoreMode();
    assert.equal(state().mode, "high");
  }
  blocked = true;
  state().restoreMode();
  assert.equal(state().mode, "high");
  state().setMode("auto");
  assert.equal(state().quality, "low");
  state().setAutomaticQuality("medium");
  assert.equal(state().quality, "medium");
  state().setMode("high");
  state().setAutomaticQuality("low");
  assert.equal(state().quality, "high", "automatic sampling cannot override manual quality");
});
