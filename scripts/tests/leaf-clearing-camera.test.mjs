import assert from "node:assert/strict";
import { test } from "node:test";
import { DoubleSide, MathUtils, Mesh, MeshBasicMaterial, Raycaster, ShaderLib, Vector3 } from "three";
import { assetPath, manifest } from "../lib/assets.mjs";
import { loadScenery } from "../lib/load-scenery.mjs";
import { loadSource } from "./helpers/load-source.mjs";

const { ARRIVAL_VIEWS, LEAF_CLEARING } = loadSource("src/constants/world/riverWalk.ts");
const { BROADLEAF_STANDS } = loadSource("src/components/world/environment/placements.ts");
const { FOREST_STANDS } = loadSource("src/components/world/environment/forestPlacements.ts");
const { TREE_SIGHT, treeSightMaterial } = loadSource("src/components/world/environment/treeSightMaterial.ts");

const [model, forest] = await Promise.all([
  loadScenery(assetPath(manifest.broadleaf.url)), loadScenery(assetPath(manifest.forest.url)),
]);

test("every ordinary cherry and evergreen gets one planted instance at both distance levels", () => {
  const { TREES } = loadSource("src/constants/world/index.ts");
  for (const species of ["cherry", "pine"]) {
    const trees = TREES.filter(t => (t.variant ?? "pine") === species);
    const stands = FOREST_STANDS.filter(s => manifest.forest[species].forms.includes(s.form));
    assert.ok(stands.every(s => s.records.length > 0));
    const placements = stands.flatMap(s => [...s.records]);
    const coords = (x, z) => x + "," + z;
    assert.deepEqual(Array.from(placements, p => coords(p.x, p.z)).sort(), Array.from(trees, p => coords(p.x, p.z)).sort());
    for (const { matrix } of placements) assert.equal(matrix.elements[13], 0);
  }
});

test("an approaching crown fades only in its foreground colour pass", () => {
  const { geometry, material: original } = model.scene.getObjectByName("SpreadingFoliage");
  const material = treeSightMaterial(geometry, original);
  assert.equal(material.map, original.map);
  assert.equal(material.alphaTest, original.alphaTest);
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader, null);
  assert.equal(shader.uniforms.treeLocalBounds.value.w, geometry.boundingSphere.radius);
  assert.match(shader.vertexShader, /#ifdef USE_INSTANCING/);
  assert.match(shader.vertexShader, /smoothstep\(reach,/);
  assert.match(shader.fragmentShader, /vViewPosition.z < vTreeSight.y/);
  assert.equal(material.transparent, false);
  assert.equal(material.depthWrite, true);
  assert.equal(material.vertexColors, true);
  material.dispose();
});

test("the landmark cherry's petal mask survives camera occlusion and restoration", async () => {
  const { scene } = await loadScenery(assetPath(manifest.scenery.tree.url));
  const { cloneCameraOccluder } = loadSource("src/hooks/useCameraOccluder.ts", { three: await import("three") });
  const resource = cloneCameraOccluder(scene);
  const original = scene.getObjectByName("OldCherryFlowers").material;
  const faded = resource.model.getObjectByName("OldCherryFlowers").material;
  assert.ok(original.alphaTest > 0.2 && !original.transparent);
  for (const opacity of [0.60, 0.20, 1]) {
    resource.setOpacity(opacity);
    assert.equal(faded.alphaTest, original.alphaTest * opacity);
    assert.equal(faded.opacity, opacity);
    assert.equal(faded.depthWrite, opacity === 1);
  }
  assert.equal(original.opacity, 1);
  resource.dispose();
});

test("the bookmark remains visible among all regular trees across desktop and mobile orbits", (context) => {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const trees = [];
  const broadleafStands = manifest.broadleaf.forms.map((form, i) => ({
    form, records: BROADLEAF_STANDS[i], detailDistance: manifest.broadleaf.detailDistance,
  }));
  const parts = [[model, broadleafStands], [forest, FOREST_STANDS]].flatMap(([gltf, stands]) =>
    gltf.scenes.flatMap((scene, level) => stands.flatMap(({ form, records, detailDistance }) =>
      ["Wood", "Foliage"].map(part => ({
        records, level, detailDistance, geometry: scene.getObjectByName(form + part + (level ? "Far" : "")).geometry,
      })))));
  for (const { records, geometry, level, detailDistance } of parts) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    for (const record of records) {
      const sphere = geometry.boundingSphere.clone().applyMatrix4(record.matrix);
      if (Math.hypot(sphere.center.x - LEAF_CLEARING.x, sphere.center.z - LEAF_CLEARING.z) > 42 + sphere.radius) continue;
      const mesh = new Mesh(geometry, material);
      mesh.matrixWorld.copy(record.matrix);
      mesh.userData.sphere = sphere;
      mesh.userData.level = level;
      mesh.userData.detailDistanceSq = detailDistance ** 2;
      mesh.userData.root = new Vector3().setFromMatrixPosition(record.matrix);
      trees.push(mesh);
    }
  }
  const eye = new Vector3(), torso = new Vector3(), focus = new Vector3(), target = new Vector3();
  const sight = new Vector3(), sphereOffset = new Vector3(), view = new Vector3(), sample = new Vector3();
  const ray = new Raycaster(), hits = [];
  const bodyPoints = [[0, 2.35], [-0.4, 1.45], [0.4, 1.45], [0, 0.65], [0, 0.25]];
  const lowPitch = Math.PI * (0.5 - 0.445);
  const setups = [
    ...Object.entries(ARRIVAL_VIEWS).map(([name, { position }]) =>
      [name, Math.hypot(position[0], position[2]), position[1]]),
    ["portrait-low", 29.4 * Math.cos(lowPitch), 29.4 * Math.sin(lowPitch)],
    ["max-zoom-low", 40 * Math.cos(lowPitch), 40 * Math.sin(lowPitch)],
  ];
  for (const [name, orbit, height] of setups) {
    let samples = 0, fullBefore = 0, fullAfter = 0, obscuredBodyPoints = 0;
    for (const [dx, dz] of [[0, 0], [-1.1, 0], [1.1, 0], [0, -1.1], [0, 1.1]]) {
      const x = LEAF_CLEARING.x + dx, z = LEAF_CLEARING.z + dz;
      torso.set(x, TREE_SIGHT.torsoHeight, z);
      for (let angle = 0; angle < 360; angle += 3) {
        const yaw = angle * Math.PI / 180, sin = Math.sin(yaw), cos = Math.cos(yaw);
        eye.set(x + orbit * sin, 1.1 + height, z + orbit * cos);
        view.set(x, 1.1, z).sub(eye).normalize();
        sight.subVectors(torso, eye);
        const torsoDepth = sight.dot(view);
        const visible = trees.filter(({ userData }) =>
          userData.level === Number(userData.root.distanceToSquared(eye) >= userData.detailDistanceSq));
        for (const mesh of visible) {
          const { sphere } = mesh.userData;
          sphereOffset.subVectors(sphere.center, eye);
          const t = MathUtils.clamp(sphereOffset.dot(sight) / sight.lengthSq(), 0, 1);
          sample.copy(eye).addScaledVector(sight, t);
          const reach = sphere.radius + t * TREE_SIGHT.bodyRadius;
          mesh.userData.visibility = MathUtils.smoothstep(sphere.center.distanceTo(sample), reach, reach + TREE_SIGHT.feather);
        }
        let before = 0, after = 0;
        for (const [side, y] of bodyPoints) {
          target.set(x + cos * side, y, z - sin * side);
          ray.ray.origin.copy(eye);
          ray.ray.direction.subVectors(target, eye).normalize();
          ray.far = eye.distanceTo(target) - 0.01;
          hits.length = 0;
          ray.intersectObjects(visible, false, hits);
          if (hits.length) before++;
          if (hits.some(hit => hit.object.userData.visibility > 0 ||
            focus.subVectors(hit.point, eye).dot(view) >= torsoDepth)) after++;
        }
        samples++;
        fullBefore += Number(before === bodyPoints.length);
        fullAfter += Number(after === bodyPoints.length);
        obscuredBodyPoints += after;
      }
    }
    context.diagnostic(`${name} full-body occlusion ${fullBefore} → ${fullAfter}/${samples}; remaining body-point hits ${obscuredBodyPoints}`);
    if (name !== "landscape") assert.ok(fullBefore > 0, "the previous mobile obstruction is exercised");
    assert.equal(obscuredBodyPoints, 0, name);
  }
  for (const { geometry } of parts) geometry.dispose();
  material.dispose();
});
