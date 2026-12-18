// Extract the original visitor's head in bind space. Its UVs, ears, eye sockets
// and muzzle stay together when the shorter plush body turns its head.
import { MathUtils, Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { encodeGlb } from "../lib/glb.mjs";
import { faceAtlasWidth } from "./classic-atlas.mjs";
import { neckY } from "./classic-body.mjs";

const smooth = (a, b, x) => MathUtils.smoothstep(x, a, b);
export const headSeatOffset = neckY - 1.42;

export async function readClassicScan(source) {
  const json = structuredClone(source.json);
  delete json.images;
  delete json.textures;
  delete json.materials;
  delete json.animations;
  delete json.meshes[0].primitives[0].material;
  const bytes = encodeGlb({ json, bin: source.bin });
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  scene.updateMatrixWorld(true);
  const { geometry, skeleton } = scene.getObjectByName("char1");
  const { position, uv, skinIndex, skinWeight } = geometry.attributes;
  const decode = new Matrix4().multiplyMatrices(skeleton.bones[0].matrixWorld, skeleton.boneInverses[0]);
  const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(decode));
  const texcoords = new Float32Array(uv.count * 2);
  const canonical = new Map();
  const weld = Uint32Array.from(points, (p, i) => {
    texcoords.set([uv.getX(i), uv.getY(i)], 2 * i);
    const key = [p.x, p.y, p.z].map(v => Math.round(v * 1e5)).join(",");
    if (!canonical.has(key)) canonical.set(key, i);
    return canonical.get(key);
  });
  return { points, texcoords, weld, indices: geometry.index.array, skinIndex, skinWeight,
    bones: skeleton.bones.map(bone => bone.name) };
}

export function buildClassicHead(scan, jointNames, simplifier, triangleBudget) {
  const { points, texcoords, weld, indices, skinIndex, skinWeight, bones } = scan;
  const position = new Float32Array(points.length * 3), normal = new Float32Array(position.length);
  const uv = texcoords.slice(), belowCollar = new Uint8Array(points.length);
  for (const [i, { x, y, z }] of points.entries()) {
    uv[2 * i] *= faceAtlasWidth;
    if (weld[i] !== i) {
      position.copyWithin(3 * i, 3 * weld[i], 3 * weld[i] + 3);
      belowCollar[i] = belowCollar[weld[i]];
      continue;
    }
    let head = 0, tail = 0;
    for (let k = 0; k < 4; k++) {
      const bone = bones[skinIndex.getComponent(i, k)], weight = skinWeight.getComponent(i, k);
      if (bone === "Head" || bone === "headfront" || bone === "head_end") head += weight;
      if (bone.startsWith("Tail")) tail += weight;
    }
    const side = Math.abs(x);
    // These are the fit used by the original face in the reference turnaround.
    const cheek = head * Math.exp(-(((y - 1.78) / 0.31) ** 2)) * smooth(0.23, 0.61, side);
    const eye = head * smooth(0.99, 1.08, z) *
      Math.exp(-(((side - 0.248) / 0.105) ** 4 + ((y - 1.946) / 0.102) ** 4));
    const ear = head * smooth(2.43, 2.71, y);
    const py = y - head * 0.025 + (y - 1.946) * eye * 0.15;
    belowCollar[i] = Number(py < 1.43 || tail > 0.25);
    if (belowCollar[i]) {
      position.set([0, neckY, 0], 3 * i);
    } else {
      const neck = 0.65 + 0.35 * smooth(1.42, 1.55, py);
      position.set([(x * (1 + 0.047 * cheek - 0.025 * ear) + (x - Math.sign(x) * 0.248) * eye * 0.16) * neck,
        py + headSeatOffset, (z - 0.5 + eye * 0.012) * neck], 3 * i);
    }
  }

  const triangles = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i], ib = indices[i + 1], ic = indices[i + 2];
    if (belowCollar[ia] + belowCollar[ib] + belowCollar[ic] >= 2) continue;
    triangles.push(ia, ib, ic);
    a.fromArray(position, 3 * ia);
    b.fromArray(position, 3 * ib).sub(a).cross(c.fromArray(position, 3 * ic).sub(a));
    for (const j of [weld[ia], weld[ib], weld[ic]]) {
      normal[3 * j] += b.x; normal[3 * j + 1] += b.y; normal[3 * j + 2] += b.z;
    }
  }
  for (let i = 0; i < weld.length; i++) {
    if (weld[i] === i) a.fromArray(normal, 3 * i).normalize().toArray(normal, 3 * i);
    else normal.copyWithin(3 * i, 3 * weld[i], 3 * weld[i] + 3);
  }

  const locks = Uint8Array.from(points, (_, i) => Number(
    Math.abs(Math.abs(position[3 * i]) - 0.248) < 0.068 && Math.abs(position[3 * i + 1] - (1.92 + headSeatOffset)) < 0.07 && position[3 * i + 2] > 0.50
  ));
  const [reduced] = simplifier.simplifyWithAttributes(Uint32Array.from(triangles), position, 3,
    uv, 2, [0.16, 0.16], locks, triangleBudget * 3, 0.017);
  const [remap, count] = simplifier.compactMesh(reduced);
  const head = { position: new Float32Array(3 * count), normal: new Float32Array(3 * count),
    uv: new Float32Array(2 * count), joints: new Uint8Array(4 * count), weights: new Float32Array(4 * count), indices: reduced };
  const skull = jointNames.indexOf("head");
  for (let i = 0; i < remap.length; i++) {
    const j = remap[i];
    if (j === 0xffffffff) continue;
    head.position.set(position.subarray(3 * i, 3 * i + 3), 3 * j);
    head.normal.set(normal.subarray(3 * i, 3 * i + 3), 3 * j);
    head.uv.set(uv.subarray(2 * i, 2 * i + 2), 2 * j);
    head.joints[4 * j] = skull;
    head.weights[4 * j] = 1;
  }
  return head;
}

// A few tiny islands on the back of the scan sample dark atlas padding.
// Move just their contaminated corners into nearby ginger, keeping the
// restored mesh, front UVs and all three shared texture maps intact.
export function cleanNapeUVs({ position, uv, indices }, { data, width, height }) {
  const valence = new Uint16Array(position.length / 3);
  for (const j of indices) valence[j]++;
  // Single-triangle scraps can straddle several unrelated atlas islands.
  // Reproject those as a unit into the uninterrupted nape patch.
  for (let i = 0; i < indices.length; i += 3) {
    const ids = indices.subarray(i, i + 3);
    if (!ids.every(j => valence[j] === 1 && position[3 * j + 2] < -.35 &&
      position[3 * j + 1] > 1.41 && position[3 * j + 1] < 2.05 && Math.abs(position[3 * j]) < .6)) continue;
    for (const j of ids) {
      uv[2 * j] = (347 + position[3 * j] * 12) / 2048;
      uv[2 * j + 1] = (987 - (position[3 * j + 1] - 1.7) * 12) / 1792;
    }
  }
  const clean = (x, y) => {
    if (x < 3 || x >= width - 3 || y < 3 || y >= height - 3) return false;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const i = 3 * ((y + dy) * width + x + dx);
      if (data[i] < 186 || data[i + 1] < 86 || data[i] - data[i + 1] < 60) return false;
    }
    return true;
  };
  for (let j = 0; j < position.length / 3; j++) {
    const y = position[3 * j + 1];
    if (position[3 * j + 2] > -.35 || y < 1.41 || y > 2.05 || Math.abs(position[3 * j]) > .6) continue;
    const x0 = Math.floor(uv[2 * j] / faceAtlasWidth * width);
    const y0 = Math.floor(uv[2 * j + 1] * height);
    if (clean(x0, y0)) continue;
    search: for (let r = 1; r <= 12; r++) {
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !clean(x0 + dx, y0 + dy)) continue;
        uv[2 * j] += dx * faceAtlasWidth / width;
        uv[2 * j + 1] += dy / height;
        break search;
      }
    }
  }
}
