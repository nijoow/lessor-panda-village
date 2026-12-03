// Fit the visitor's marked face and plush body to the village's nine-action rig.
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Matrix4, Quaternion, Vector3 } from "three";
import { assetPath, manifest, sourcePath } from "./lib/assets.mjs";
import { accessorInfo, encodeGlb, parseGlb, readComponent, readGlb, writeGlb } from "./lib/glb.mjs";
import { buildVisitorLods } from "./visitor/lods.mjs";
import { bakeVisitorGaits } from "./visitor/gaits.mjs";
import { classicBodyU, packClassicAtlas } from "./visitor/classic-atlas.mjs";
import { armLengthScale, buildClassicArms } from "./visitor/classic-arms.mjs";
import { buildClassicBody, buildKerchief } from "./visitor/classic-body.mjs";
import { buildClassicCoat } from "./visitor/classic-coat.mjs";
import { loadClassicMesh, fitClassicHead, hindPawSetback } from "./visitor/classic-skin.mjs";

const fromCli = createRequire(import.meta.resolve("@gltf-transform/cli"));
const { MeshoptSimplifier } = fromCli("meshoptimizer");
const classic = readGlb(sourcePath(manifest.player.sources.base));
const rig = readGlb(assetPath("/models/player/repa-quality.glb"));
const { json, bin } = rig,
  mesh = json.meshes[0],
  primitive = mesh.primitives[0];
const jointNames = json.skins[0].joints.map((i) => json.nodes[i].name);
const arms = buildClassicArms(jointNames);
const fur = buildClassicBody(jointNames);
const scarf = buildKerchief(jointNames);
const original = await loadClassicMesh(classic);
const albedo = await buildClassicCoat(classic, original);
const { position, joints, weights, belowCollar } = fitClassicHead(original, jointNames);

// UV islands on the original scan can share a physical vertex. Use one rest
// position, skin and area-weighted normal there so movement cannot open a seam.
const { weld } = original;
for (let i = 0; i < weld.length; i++) {
  const other = weld[i];
  if (other !== i) {
    position.copyWithin(3 * i, 3 * other, 3 * other + 3);
    joints.copyWithin(4 * i, 4 * other, 4 * other + 4);
    weights.copyWithin(4 * i, 4 * other, 4 * other + 4);
  }
}
const normal = new Float32Array(position.length);
const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3();
const bodyIndices = [];
for (let k = 0; k < original.indices.length; k += 3) {
  const ia = original.indices[k],
    ib = original.indices[k + 1],
    ic = original.indices[k + 2];
  if (belowCollar[weld[ia]] + belowCollar[weld[ib]] + belowCollar[weld[ic]] >= 2) continue;
  bodyIndices.push(ia, ib, ic);
  a.fromArray(position, 3 * ia);
  b.fromArray(position, 3 * ib);
  c.fromArray(position, 3 * ic);
  const n = b.sub(a).cross(c.sub(a));
  for (const i of [weld[ia], weld[ib], weld[ic]]) {
    normal[3 * i] += n.x;
    normal[3 * i + 1] += n.y;
    normal[3 * i + 2] += n.z;
  }
}
for (let i = 0; i < weld.length; i++) {
  const j = weld[i];
  if (j !== i) {
    normal.copyWithin(3 * i, 3 * j, 3 * j + 3);
    continue;
  }
  a.fromArray(normal, 3 * j).normalize();
  a.toArray(normal, 3 * i);
}

await MeshoptSimplifier.ready;
const imageBytes = await packClassicAtlas(albedo);
const uv = original.texcoords;
for (let i = 0; i < uv.length; i += 2) uv[i] *= classicBodyU;
const locks = new Uint8Array(original.points.length);
// Preserve the eye samples when simplifying the face.
for (let i = 0; i < locks.length; i++) {
  if (Math.abs(Math.abs(position[3 * i]) - 0.248) < 0.068 &&
      Math.abs(position[3 * i + 1] - 1.92) < 0.07 && position[3 * i + 2] > 0.5) locks[i] = 1;
}
const fields = ["head", "spine"];
const stride = fields.length + 2,
  metrics = new Float32Array(original.points.length * stride);
for (let i = 0; i < original.points.length; i++) {
  const start = i * stride;
  metrics[start] = uv[2 * i];
  metrics[start + 1] = uv[2 * i + 1];
  for (let k = 0; k < 4; k++) {
    const name = jointNames[joints[4 * i + k]].split(".")[0],
      field = fields.indexOf(name);
    if (field >= 0) metrics[start + 2 + field] += weights[4 * i + k];
  }
}
const furPositions = Float32Array.from(fur.position);
const pawLocks = Uint8Array.from({ length: furPositions.length / 3 }, (_, i) => Number(furPositions[3*i+1] < 0.081));
const [furIndices] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(fur.indices), furPositions, 3,
  Float32Array.from(fur.uv), 2, [1, 1], pawLocks, 5600 * 3, 0.009);
const [furMap, furCount] = MeshoptSimplifier.compactMesh(furIndices);
for (const [key, size] of [["position",3],["normal",3],["joints",4],["weights",4],["uv",2]]) {
  const packed = new Array(furCount * size);
  for (let i=0; i<furMap.length; i++) if (furMap[i] !== 0xffffffff) {
    for (let k=0; k<size; k++) packed[furMap[i]*size+k] = fur[key][i*size+k];
  }
  fur[key] = packed;
}
fur.indices = furIndices;
const additions = [fur, arms, scarf];
const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
  Uint32Array.from(bodyIndices),
  position,
  3,
  metrics,
  stride,
  [0.16, 0.16, ...fields.map(() => 0.18)],
  locks,
  18000 * 3 - additions.reduce((sum, part) => sum + part.indices.length, 0),
  0.017,
);
const [remap, bodyCount] = MeshoptSimplifier.compactMesh(reduced);
let count = bodyCount;
const assembled = [...reduced];
for (const part of additions) {
  for (const i of part.indices) assembled.push(count+i);
  count += part.position.length / 3;
}
const nearIndices = Uint16Array.from(assembled);
if (count > 65535 || nearIndices.length > 19600 * 3) throw Error("Classic visitor exceeds the near geometry budget");
const changed = new Map();
function compact(data, stride, attribute) {
  const packed = new data.constructor(count * stride);
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] !== 0xffffffff) packed.set(data.subarray(i * stride, (i + 1) * stride), remap[i] * stride);
  }
  let offset = bodyCount * stride;
  for (const part of additions) {
    packed.set(part[attribute], offset);
    offset += part[attribute].length;
  }
  return packed;
}
function setAttribute(name, packed, stride) {
  const accessor = json.accessors[primitive.attributes[name]];
  accessor.count = count;
  if (accessor.min || accessor.max) {
    accessor.min = Array(stride).fill(Infinity);
    accessor.max = Array(stride).fill(-Infinity);
    for (let i = 0; i < packed.length; i++) {
      const k = i % stride;
      accessor.min[k] = Math.min(accessor.min[k], packed[i]);
      accessor.max[k] = Math.max(accessor.max[k], packed[i]);
    }
  }
  changed.set(accessor.bufferView, Buffer.from(packed.buffer));
}
setAttribute("POSITION", compact(position, 3, "position"), 3);
setAttribute("NORMAL", compact(normal, 3, "normal"), 3);
setAttribute("TEXCOORD_0", compact(uv, 2, "uv"), 2);
setAttribute("WEIGHTS_0", compact(weights, 4, "weights"), 4);
setAttribute("JOINTS_0", compact(joints, 4, "joints"), 4);
const indices = json.accessors[primitive.indices];
indices.count = nearIndices.length;
changed.set(indices.bufferView, Buffer.from(nearIndices.buffer));

// A static pivot turns the native side-swept tail chain down the center of the
// classic brush. The authored tail tracks remain usable in every animation.
const id = (name) => json.nodes.findIndex((n) => n.name === name);
const hips = json.nodes[id("hips")],
  tail = id("tail.01");
const bind = accessorInfo(rig, json.skins[0].inverseBindMatrices);
const inverseBinds = Float32Array.from({ length: bind.accessor.count * 16 }, (_, i) =>
  readComponent(bind, Math.floor(i / 16), i % 16),
);
const rest = (name) => new Matrix4().fromArray(inverseBinds, 16 * jointNames.indexOf(name)).invert();
const shift = new Matrix4().makeTranslation(0, 0, -hindPawSetback);
for (const side of [".L", ".R"]) {
  const shoulder = new Vector3().setFromMatrixPosition(rest("arm" + side));
  for (const segment of ["forearm", "hand"]) {
    const name = segment + side, matrix = rest(name);
    const shortened = new Vector3().setFromMatrixPosition(matrix).sub(shoulder).multiplyScalar(armLengthScale).add(shoulder);
    matrix.setPosition(shortened).invert().toArray(inverseBinds, 16 * jointNames.indexOf(name));
    json.nodes[id(name)].translation = json.nodes[id(name)].translation.map(x => x * armLengthScale);
  }
  json.nodes[id("leg" + side)].translation[2] -= hindPawSetback;
  for (const segment of ["leg", "shin", "foot"]) {
    const name = segment + side;
    shift.clone().multiply(rest(name)).invert().toArray(inverseBinds, 16 * jointNames.indexOf(name));
  }
}
const anchor = new Vector3().setFromMatrixPosition(rest("tail.01"));
const axis = new Vector3().setFromMatrixPosition(rest("tail.03")).sub(anchor).normalize();
const turn = new Quaternion().setFromUnitVectors(axis, new Vector3(0.19, 0.045, -0.98).normalize());
const frame = new Matrix4().makeRotationFromQuaternion(turn);
frame.setPosition(new Vector3(0.012, 0.72, -0.56).sub(anchor.clone().applyQuaternion(turn)));
const hipsRest = rest("hips");
const pivot = hipsRest.clone().invert().multiply(frame).multiply(hipsRest);
hips.children[hips.children.indexOf(tail)] = json.nodes.length;
json.nodes.push({ name: "ClassicBrushPivot", children: [tail], matrix: pivot.toArray() });
for (const name of ["tail.01", "tail.02", "tail.03"]) {
  frame
    .clone()
    .multiply(rest(name))
    .invert()
    .toArray(inverseBinds, 16 * jointNames.indexOf(name));
}
changed.set(bind.accessor.bufferView, Buffer.from(inverseBinds.buffer));

const material = json.materials[0],
  image = json.images[json.textures[material.pbrMetallicRoughness.baseColorTexture.index].source];
const oldNormal = json.images[json.textures[material.normalTexture.index].source];
changed.set(oldNormal.bufferView, Buffer.alloc(4));
changed.set(image.bufferView, imageBytes);
delete material.normalTexture;
delete material.doubleSided;
material.name = "Rust fur and vermilion kerchief";
material.pbrMetallicRoughness = { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.88 };
json.images = [{ ...image, name: "Classic red panda coat", mimeType: "image/jpeg" }];
json.textures = [{ sampler: 0, source: 0 }];
mesh.name = "Classic red panda";
json.nodes.find((n) => n.mesh === 0).name = "ClassicVisitorBody";
json.asset.extras = { visitorSource: manifest.player.sources.base, motionSource: "repa-quality" };

let size = 0;
const chunks = [];
for (const [i, view] of json.bufferViews.entries()) {
  const start = view.byteOffset ?? 0;
  const data = changed.get(i) ?? bin.subarray(start, start + view.byteLength);
  view.byteOffset = size;
  view.byteLength = data.length;
  const pad = (4 - (data.length % 4)) % 4;
  chunks.push(data, Buffer.alloc(pad));
  size += data.length + pad;
}
json.buffers[0].byteLength = size;
const model = parseGlb(encodeGlb({ json, bin: Buffer.concat(chunks) }));
// Standing support is under the pelvis. On the bench, slide the sockets
// forward with the haunches so both pads reach the existing footstool.
const shortenedTracks = new Set();
for (const clip of model.json.animations) {
  for (const channel of clip.channels) {
    const target = channel.target;
    if (target.path !== "translation") continue;
    const name = model.json.nodes[target.node].name;
    const sampler = clip.samplers[channel.sampler];
    const times = accessorInfo(model, sampler.input), values = accessorInfo(model, sampler.output);
    if (/^(forearm|hand)\.[LR]$/.test(name)) {
      if (shortenedTracks.has(sampler.output)) continue;
      shortenedTracks.add(sampler.output);
      for (let i=0; i<values.accessor.count; i++) for(let k=0; k<3; k++)
        model.bin.writeFloatLE(readComponent(values,i,k)*armLengthScale,values.offset+i*values.stride+4*k);
      for (const bound of ["min","max"]) if (values.accessor[bound])
        values.accessor[bound] = values.accessor[bound].map(v => v * armLengthScale);
      continue;
    }
    if (clip.name === "RepaSit" || !/^leg\.[LR]$/.test(name)) continue;
    const last = times.accessor.count - 1, start = readComponent(times, 0, 0);
    const duration = readComponent(times, last, 0) - start;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= last; i++) {
      const t = (readComponent(times, i, 0) - start) / duration;
      const ease = t * t * (3 - 2 * t);
      const standing = clip.name === "RepaSitDown" ? 1 - ease : clip.name === "RepaStandUp" ? ease : 1;
      const z = readComponent(values, i, 2) - hindPawSetback * standing;
      model.bin.writeFloatLE(z, values.offset + i * values.stride + 8);
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
    }
    if (values.accessor.min) values.accessor.min[2] = lo;
    if (values.accessor.max) values.accessor.max[2] = hi;
  }
}
for (const [view, track] of bakeVisitorGaits(model)) {
  const target = model.json.bufferViews[view];
  if (track.length !== target.byteLength) throw Error("Gait sample count changed");
  track.copy(model.bin, target.byteOffset);
}

const stage = mkdtempSync(join(tmpdir(), "classic-visitor-"));
try {
  const staged = join(stage, "visitor-classic.glb");
  writeGlb(staged, model);
  await buildVisitorLods(staged, assetPath("/models/player"));
  console.log("Classic visitor:", nearIndices.length / 3, "triangles,", count, "vertices");
} finally {
  rmSync(stage, { recursive: true, force: true });
}
