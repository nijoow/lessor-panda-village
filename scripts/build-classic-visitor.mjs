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
import { packClassicAtlas } from "./visitor/classic-atlas.mjs";
import { armLengthScale, buildClassicArms } from "./visitor/classic-arms.mjs";
import { buildClassicBody, buildKerchief, isSeatContact, neckY } from "./visitor/classic-body.mjs";
import { buildClassicCoat } from "./visitor/classic-coat.mjs";
import { buildClassicHead, cleanNapeUVs, readClassicScan } from "./visitor/classic-head.mjs";

const fromCli = createRequire(import.meta.resolve("@gltf-transform/cli"));
const { MeshoptSimplifier } = fromCli("meshoptimizer");
const hindPawSetback = 0.32;
const rig = readGlb(sourcePath(manifest.player.sources.motion));
const { json, bin } = rig,
  mesh = json.meshes[0],
  primitive = mesh.primitives[0];
const jointNames = json.skins[0].joints.map((i) => json.nodes[i].name);
const arms = buildClassicArms(jointNames);
const fur = buildClassicBody(jointNames);
const scarf = buildKerchief(jointNames);
const source = readGlb(sourcePath(manifest.player.sources.base));
const scan = await readClassicScan(source);
const coat = await buildClassicCoat(source, scan);
const [colorMap, normalMap, roughnessMap] = await packClassicAtlas(coat);
await MeshoptSimplifier.ready;
// Lock the restored head reduction independently of changes below the neck.
const headBudget = 7832;
const furBudget = 18000 - headBudget - (arms.indices.length + scarf.indices.length) / 3;
const furPositions = Float32Array.from(fur.position);
// Both the sole roll and the narrow seat contact need stable support vertices.
const pawLocks = Uint8Array.from({ length: furPositions.length / 3 }, (_, i) =>
  Number(furPositions[3 * i + 1] < 0.081 || isSeatContact(...furPositions.subarray(3 * i, 3 * i + 3))),
);
const [furIndices] = MeshoptSimplifier.simplifyWithAttributes(
  Uint32Array.from(fur.indices),
  furPositions,
  3,
  Float32Array.from(fur.uv),
  2,
  [1, 1],
  pawLocks,
  furBudget * 3,
  0.009,
);
const [furMap, furCount] = MeshoptSimplifier.compactMesh(furIndices);
for (const [key, size] of [
  ["position", 3],
  ["normal", 3],
  ["joints", 4],
  ["weights", 4],
  ["uv", 2],
]) {
  const packed = new Array(furCount * size);
  for (let i = 0; i < furMap.length; i++)
    if (furMap[i] !== 0xffffffff) {
      for (let k = 0; k < size; k++) packed[furMap[i] * size + k] = fur[key][i * size + k];
    }
  fur[key] = packed;
}
fur.indices = furIndices;
const parts = [fur, arms, scarf];
const head = buildClassicHead(scan, jointNames, MeshoptSimplifier, headBudget);
cleanNapeUVs(head, coat);
parts.push(head);
let count = 0;
const assembled = [];
for (const part of parts) {
  for (const i of part.indices) assembled.push(count + i);
  count += part.position.length / 3;
}
const nearIndices = Uint16Array.from(assembled);
if (count > 65535 || nearIndices.length > 18000 * 3)
  throw Error("Classic visitor exceeds the near geometry budget");
const changed = new Map();
function assemble(attribute, stride, Type) {
  const packed = new Type(count * stride);
  let offset = 0;
  for (const part of parts) {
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
setAttribute("POSITION", assemble("position", 3, Float32Array), 3);
setAttribute("NORMAL", assemble("normal", 3, Float32Array), 3);
setAttribute("TEXCOORD_0", assemble("uv", 2, Float32Array), 2);
const jointIds = assemble("joints", 4, Uint8Array);
const weights = assemble("weights", 4, Float32Array);
for (let i = 0; i < jointIds.length; i++) if (!weights[i]) jointIds[i] = 0;
setAttribute("WEIGHTS_0", weights, 4);
setAttribute("JOINTS_0", jointIds, 4);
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
// Place the head's turning pivot just inside the folded neck, including on head turns.
const headRest = rest("head"),
  headNode = json.nodes[id("head")];
const headLift = neckY + 0.012 - new Vector3().setFromMatrixPosition(headRest).y;
headNode.translation[1] += headLift;
new Matrix4()
  .makeTranslation(0, headLift, 0)
  .multiply(headRest)
  .invert()
  .toArray(inverseBinds, 16 * jointNames.indexOf("head"));
const shift = new Matrix4().makeTranslation(0, 0, -hindPawSetback);
for (const side of [".L", ".R"]) {
  const shoulder = new Vector3().setFromMatrixPosition(rest("arm" + side));
  for (const segment of ["forearm", "hand"]) {
    const name = segment + side,
      matrix = rest(name);
    const shortened = new Vector3()
      .setFromMatrixPosition(matrix)
      .sub(shoulder)
      .multiplyScalar(armLengthScale)
      .add(shoulder);
    matrix
      .setPosition(shortened)
      .invert()
      .toArray(inverseBinds, 16 * jointNames.indexOf(name));
    json.nodes[id(name)].translation = json.nodes[id(name)].translation.map((x) => x * armLengthScale);
  }
  json.nodes[id("leg" + side)].translation[2] -= hindPawSetback;
  for (const segment of ["leg", "shin", "foot"]) {
    const name = segment + side;
    shift
      .clone()
      .multiply(rest(name))
      .invert()
      .toArray(inverseBinds, 16 * jointNames.indexOf(name));
  }
}
// Fit the two distal pivots to the shorter upturned brush without changing the timing of its sway.
const brushLengthScale = 0.76;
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
  const joint = rest(name);
  if (name !== "tail.01") {
    const at = new Vector3()
      .setFromMatrixPosition(joint)
      .sub(anchor)
      .multiplyScalar(brushLengthScale)
      .add(anchor);
    joint.setPosition(at);
    json.nodes[id(name)].translation = json.nodes[id(name)].translation.map((v) => v * brushLengthScale);
  }
  frame
    .clone()
    .multiply(joint)
    .invert()
    .toArray(inverseBinds, 16 * jointNames.indexOf(name));
}
changed.set(bind.accessor.bufferView, Buffer.from(inverseBinds.buffer));

const material = json.materials[0],
  image = json.images[json.textures[material.pbrMetallicRoughness.baseColorTexture.index].source];
const sourceNormal = json.images[json.textures[material.normalTexture.index].source];
const roughnessView = json.bufferViews.length;
json.bufferViews.push({ buffer: 0, byteLength: roughnessMap.length });
changed.set(image.bufferView, colorMap);
changed.set(sourceNormal.bufferView, normalMap);
changed.set(roughnessView, roughnessMap);
delete material.doubleSided;
material.name = "Ginger and cocoa plush";
material.normalTexture = { index: 1, scale: 0.35 };
material.pbrMetallicRoughness = {
  baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1, metallicRoughnessTexture: { index: 2 },
};
json.images = [
  { ...image, name: "Coat markings and facial features", mimeType: "image/jpeg" },
  { ...sourceNormal, name: "Brushed coat nap", mimeType: "image/jpeg" },
  { bufferView: roughnessView, name: "Fur, cornea, nose and kerchief roughness", mimeType: "image/png" },
];
json.textures = json.images.map((_, source) => ({ sampler: 0, source }));
mesh.name = "Classic red panda";
json.nodes.find((n) => n.mesh === 0).name = "ClassicVisitorBody";
json.asset.extras = { visitorSource: "classic-plush", headSource: manifest.player.sources.base, motionSource: "repa-quality" };

// The original walk/run hold the spine and head on two static keys.
// Give these rotations the same clock as the feet before baking motion.
for (const clip of json.animations.filter(a => /^Repa(Walk|Run)$/.test(a.name))) {
  const rotation = name => clip.channels.find(ch =>
    ch.target.path === "rotation" && ch.target.node === id(name));
  const clock = clip.samplers[rotation("hips").sampler].input;
  for (const name of ["spine", "head"]) {
    const track = clip.samplers[rotation(name).sampler];
    const output = json.accessors[track.output];
    if (output.count !== 2 || track.interpolation !== "STEP") {
      throw Error("Expected a static visitor " + name + " rotation");
    }
    const values = accessorInfo(rig, track.output);
    const rest = Array.from({ length: 4 }, (_, i) => readComponent(values, 0, i));
    track.input = clock;
    track.interpolation = "LINEAR";
    output.count = json.accessors[clock].count;
    const keys = Float32Array.from({ length: 4 * output.count }, (_, i) => rest[i % 4]);
    changed.set(output.bufferView, Buffer.from(keys.buffer));
  }
}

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
const headTracks = new Set();
for (const clip of model.json.animations) {
  for (const channel of clip.channels) {
    const target = channel.target;
    if (target.path !== "translation") continue;
    const name = model.json.nodes[target.node].name;
    const sampler = clip.samplers[channel.sampler];
    const times = accessorInfo(model, sampler.input),
      values = accessorInfo(model, sampler.output);
    if (name === "head") {
      if (headTracks.has(sampler.output)) continue;
      headTracks.add(sampler.output);
      for (let i = 0; i < values.accessor.count; i++)
        model.bin.writeFloatLE(readComponent(values, i, 1) + headLift, values.offset + i * values.stride + 4);
      for (const bound of ["min", "max"]) if (values.accessor[bound]) values.accessor[bound][1] += headLift;
      continue;
    }
    const lengthScale = /^(forearm|hand)\.[LR]$/.test(name)
      ? armLengthScale
      : /^tail\.0[23]$/.test(name)
        ? brushLengthScale
        : 1;
    if (lengthScale !== 1) {
      if (shortenedTracks.has(sampler.output)) continue;
      shortenedTracks.add(sampler.output);
      for (let i = 0; i < values.accessor.count; i++)
        for (let k = 0; k < 3; k++)
          model.bin.writeFloatLE(
            readComponent(values, i, k) * lengthScale,
            values.offset + i * values.stride + 4 * k,
          );
      for (const bound of ["min", "max"])
        if (values.accessor[bound]) values.accessor[bound] = values.accessor[bound].map((v) => v * lengthScale);
      continue;
    }
    if (clip.name === "RepaSit" || !/^leg\.[LR]$/.test(name)) continue;
    const last = times.accessor.count - 1,
      start = readComponent(times, 0, 0);
    const duration = readComponent(times, last, 0) - start;
    let lo = Infinity,
      hi = -Infinity;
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
