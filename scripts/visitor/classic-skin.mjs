// Fit the pre-overhaul red panda to the village's animated skeleton in bind space.
import { Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { encodeGlb } from "../lib/glb.mjs";

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Mesh and hip sockets must move together so the pad rolls about its ankle.
export const hindPawSetback = 0.32;

export async function loadClassicMesh(source) {
  const json = structuredClone(source.json);
  // Decode the quantized authoring mesh without initializing browser texture loaders in Node.
  delete json.images;
  delete json.textures;
  delete json.materials;
  delete json.animations;
  delete json.meshes[0].primitives[0].material;
  const bytes = encodeGlb({ json, bin: source.bin });
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  scene.updateMatrixWorld(true);
  const mesh = scene.getObjectByName("char1");
  const skin = mesh.skeleton;
  // Mesh quantization is folded into the inverse bind matrices. Undo it once
  // in the original rest pose, including the cm-to-world transform.
  const decode = new Matrix4().multiplyMatrices(skin.bones[0].matrixWorld, skin.boneInverses[0]);
  const geometry = mesh.geometry;
  const { position, uv, skinIndex, skinWeight } = geometry.attributes;
  const points = [],
    texcoords = new Float32Array(uv.count * 2);
  for (let i = 0; i < position.count; i++) {
    points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(decode));
    texcoords.set([uv.getX(i), uv.getY(i)], i * 2);
  }
  const canonical = new Map(),
    weld = new Uint32Array(points.length);
  for (const [i, p] of points.entries()) {
    const key = p
      .toArray()
      .map((v) => Math.round(v * 1e5))
      .join(",");
    if (!canonical.has(key)) canonical.set(key, i);
    weld[i] = canonical.get(key);
  }
  return {
    points,
    weld,
    texcoords,
    indices: geometry.index.array,
    skinIndex,
    skinWeight,
    bones: skin.bones.map((b) => b.name),
  };
}

// The original coat markings and expression belong to the head. Close its base
// inside the kerchief so none of the scanned belly or fused limbs are rendered.
export function fitClassicHead(classic, jointNames) {
  const { points, skinIndex, skinWeight, bones } = classic;
  const position = new Float32Array(points.length * 3);
  const joints = new Uint8Array(points.length * 4);
  const weights = new Float32Array(points.length * 4);
  const belowCollar = new Uint8Array(points.length);
  const headJoint = jointNames.indexOf("head"), spineJoint = jointNames.indexOf("spine");
  for (const [i, { x, y, z }] of points.entries()) {
    let head = 0, tail = 0;
    for (let k = 0; k < 4; k++) {
      const name = bones[skinIndex.getComponent(i, k)];
      if (name === "Head" || name === "headfront" || name === "head_end") head += skinWeight.getComponent(i, k);
      if (name.startsWith("Tail")) tail += skinWeight.getComponent(i, k);
    }
    const side = Math.abs(x);
    const cheek = head * Math.exp(-(((y - 1.78) / 0.31) ** 2)) * smooth(0.23, 0.61, side);
    const eye = head * smooth(0.99, 1.08, z) *
      Math.exp(-(((side - 0.248) / 0.105) ** 4 + ((y - 1.946) / 0.102) ** 4));
    const ear = head * smooth(2.43, 2.71, y);
    const py = y - head * 0.025 + (y - 1.946) * eye * 0.15;
    const neck = 0.65 + 0.35 * smooth(1.42, 1.55, py);
    belowCollar[i] = Number(py < 1.43 || tail > 0.25);
    if (belowCollar[i]) position.set([0, 1.42, 0], 3 * i);
    else position.set([
      (x * (1 + 0.047 * cheek - 0.025 * ear) + (x - Math.sign(x) * 0.248) * eye * 0.16) * neck,
      py, (z - 0.5 + eye * 0.012) * neck,
    ], 3 * i);
    joints.set([headJoint, spineJoint, 0, 0], i * 4);
    const skull = smooth(1.43, 1.56, py);
    weights.set([skull, 1 - skull, 0, 0], i * 4);
  }
  return { position, joints, weights, belowCollar };
}
