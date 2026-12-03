import assert from "node:assert/strict";
import { AnimationMixer, LoopOnce, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readGlb, encodeGlb } from "../../lib/glb.mjs";
import { loadSource } from "./load-source.mjs";

export async function loadPlayerRig(publicUrl) {
  const path = publicUrl.split("?")[0];
  assert.match(path, /^\/models\/player\/.+\.glb$/);
  const { json, bin } = readGlb(new URL(`../../../public${path}`, import.meta.url));
  // The CPU-only loader keeps the mesh, shape keys, skin and every animation track.
  delete json.images;
  delete json.textures;
  delete json.materials;
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives) delete primitive.material;
  }
  const bytes = encodeGlb({ json, bin });
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
}

function sampleClip(scene, clip, samples, visit) {
  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  for (let i = 0; i < samples; i++) {
    mixer.setTime(clip.duration * i / (samples - 1));
    scene.updateMatrixWorld(true);
    visit();
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
}

function range(values) {
  assert.ok(values.length && values.every(Number.isFinite), "no contact vertices found for a sampled pose");
  return [Math.min(...values), Math.max(...values)].map(n => Number(n.toFixed(6)));
}

export function weightedFeet(scene) {
  const feet = [[], []];
  scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < skinIndex.count; i++) {
      for (let j = 0; j < 4; j++) {
        if (skinWeight.getComponent(i, j) <= 0.35) continue;
        const name = mesh.skeleton.bones[skinIndex.getComponent(i, j)].name;
        if (name === "footL") feet[0].push([mesh, i]);
        if (name === "footR") feet[1].push([mesh, i]);
      }
    }
  });
  assert.ok(feet.every(foot => foot.length), "both soles must be skinned to the foot bones");
  return feet;
}

export function soleHeights(feet) {
  const point = new Vector3();
  return feet.map(foot => {
    let y = Infinity;
    for (const [mesh, i] of foot)
      y = Math.min(y, mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y);
    return y;
  });
}

export function measureGait(scene, clip, samples) {
  const feet = weightedFeet(scene);
  const left = [], right = [], support = [];
  sampleClip(scene, clip, samples, () => {
    const [l, r] = soleHeights(feet);
    left.push(l);
    right.push(r);
    support.push(Math.min(l, r));
  });
  return {
    duration: clip.duration,
    leftRange: range(left), rightRange: range(right), supportRange: range(support),
    supportAtQuarterPhases: [0, 0.25, 0.5, 0.75, 1].map(phase =>
      Number(support[Math.round((samples - 1) * phase)].toFixed(6))),
  };
}

export function measureChestStrap(scene, clip, samples) {
  const { VisitorSatchel } = loadSource("src/components/world/VisitorSatchel.tsx", {
    react: { useMemo: factory => factory() },
  });
  scene.updateMatrixWorld(true);
  const props = VisitorSatchel({ scene }).props;
  const accessory = new Mesh(props.geometry, new MeshBasicMaterial());
  const meshes = [];
  scene.traverse(mesh => { if (mesh.isSkinnedMesh) meshes.push(mesh); });
  // Seven sample points down the front diagonal, from shoulder to hip.
  const front = [
    [.22, 1.13, .498], [.125, 1.08, .556], [.02, 1.03, .597], [-.08, .982, .60],
    [-.18, .94, .591], [-.26, .90, .56], [-.34, .86, .503],
  ].map(([x, y, z]) => new Vector3(x, y, z));
  const gaps = [];
  const ray = new Raycaster(undefined, new Vector3(0, 0, -1));
  sampleClip(scene, clip, samples, () => {
    props.onBeforeRender.call(accessory);
    for (const point of front) {
      ray.ray.origin.copy(point).applyMatrix4(accessory.matrixWorld).z += 4;
      const strap = ray.intersectObject(accessory)[0];
      const chest = ray.intersectObjects(meshes, false)[0];
      assert.ok(strap && chest, "front ray should hit both the chest strap and the body");
      gaps.push(chest.distance - strap.distance);
    }
  });
  accessory.material.dispose();
  return { samples: gaps.length, visible: gaps.filter(gap => gap > 0).length, frontSurfaceGap: range(gaps) };
}

export function measureBench(scene, clip, role, samples) {
  const { RIVER_BENCH_SPEC: bench, BENCH_SPEC } = loadSource("src/constants/world/objects.ts");
  const { Bench } = loadSource("src/components/world/environment/Structures.tsx", {
    "@react-three/drei": { useGLTF: { preload() {} }, Text: () => null },
  });
  const element = Bench({ position: [0, 0, 0], sharedWithRepa: true });
  const geometry = element.props.children[0].props.geometry;
  const outline = geometry.parameters.shapes.getPoints(geometry.parameters.options.curveSegments);
  const thickness = geometry.parameters.options.depth;
  const { slot, footrestTop } = bench.seats[role];
  const groupY = role === "visitor" ? BENCH_SPEC.groupY : 0;

  // The extruded seat shape is rotated -pi/2 about X. Its local Y maps to -Z.
  function onSeat(x, z) {
    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const a = outline[i], b = outline[j];
      if ((a.y > -z) !== (b.y > -z) && x < (b.x - a.x) * (-z - a.y) / (b.y - a.y) + a.x)
        inside = !inside;
    }
    return inside;
  }
  const vertices = [];
  scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < skinIndex.count; i++) {
      let strongest = 0;
      for (let j = 1; j < 4; j++)
        if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, strongest)) strongest = j;
      vertices.push([mesh, i, mesh.skeleton.bones[skinIndex.getComponent(i, strongest)].name]);
    }
  });
  assert.ok(vertices.some(([, , bone]) => bone.startsWith("tail")), "seated tail must be measured");
  const rump = [], left = [], right = [], foot = [];
  const p = new Vector3();
  let penetrations = 0, xMin = Infinity, xMax = -Infinity;
  sampleClip(scene, clip, samples, () => {
    let minRump = Infinity, minLeft = Infinity, minRight = Infinity;
    for (const [mesh, i, bone] of vertices) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld);
      const x = p.x + slot, y = p.y + groupY, z = p.z + bench.frontOffset;
      xMin = Math.min(xMin, x);
      xMax = Math.max(xMax, x);
      if (Math.abs(p.x) < bench.footrestWidth / 2 && Math.abs(z - bench.footrestZ) < bench.footrestDepth / 2) {
        if (bone === "footL") minLeft = Math.min(minLeft, y - footrestTop);
        if (bone === "footR") minRight = Math.min(minRight, y - footrestTop);
      }
      if (/hips|haunch|pelvis/.test(bone) && onSeat(x, z)) minRump = Math.min(minRump, y - bench.seatTop);
      // Allow up to 8 mm of intentional contact at the top and bottom of the board.
      if (bone.startsWith("tail") && y > bench.seatTop - thickness + 0.008 && y < bench.seatTop - 0.008 && onSeat(x, z))
        penetrations++;
    }
    rump.push(minRump);
    left.push(minLeft);
    right.push(minRight);
    foot.push(Math.min(minLeft, minRight));
  });
  return {
    seat: role, footrestTop,
    footGapRange: range(foot), leftFootGapRange: range(left), rightFootGapRange: range(right),
    rumpGapRange: range(rump), tailVertexSamplesInsideBoard: penetrations, xSpan: range([xMin, xMax]),
  };
}
