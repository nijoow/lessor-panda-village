import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { bakeDistancePaletteUVs } from "./classic-atlas.mjs";
import { brushSilhouetteAnchors, brushVertexKey } from "./classic-brush.mjs";
import { sourcePath } from "../lib/assets.mjs";
import { accessorInfo, readComponent, readGlb, writeFileAtomic } from "../lib/glb.mjs";
import { triangles, validatePlayerLod } from "../lib/player-lod.mjs";
import { publishAssetSet } from "../lib/publish-assets.mjs";

// Resolve the tooling from the declared CLI dev dependency, including with pnpm's isolated layout.
const fromCli = createRequire(import.meta.resolve("@gltf-transform/cli"));
const { NodeIO } = fromCli("@gltf-transform/core");
const { KHRMaterialsSpecular } = fromCli("@gltf-transform/extensions");
const { compactPrimitive, prune, weld } = fromCli("@gltf-transform/functions");
const { MeshoptSimplifier } = fromCli("meshoptimizer");

const levels = [
  { name: "medium", ratio: 0.28, error: 0.008 },
  { name: "far", ratio: 0.09, error: 0.025 },
];

async function reduceGeometry(io, bytes, { name, ratio, error }) {
  const document = await io.readBinary(bytes);
  const root = document.getRoot();
  const [mesh] = root.listMeshes();
  if (root.listMeshes().length !== 1 || mesh.listPrimitives().length !== 1) {
    throw new Error("Expected one skinned visitor body.");
  }
  const [primitive] = mesh.listPrimitives();
  const body = root.listNodes().find((node) => node.getMesh() === mesh);
  // A glTF skin is evaluated in world space. Keep its original rest transform as a scene root.
  const bindTransform = body.getWorldMatrix();
  root.getDefaultScene().addChild(body);
  body.setMatrix(bindTransform);
  const palette = name === "far";
  if (palette) await bakeDistancePaletteUVs(primitive);
  primitive.setMaterial(null);
  for (const clip of root.listAnimations()) {
    for (const channel of clip.listChannels()) channel.dispose();
    for (const sampler of clip.listSamplers()) sampler.dispose();
    clip.dispose();
  }
  for (const extension of root.listExtensionsUsed()) extension.dispose();
  await document.transform(prune({ keepAttributes: true, keepLeaves: true }), weld());

  const position = primitive.getAttribute("POSITION");
  const positions = position.getArray();
  const locks = new Uint8Array(position.getCount());
  // Retain the support pads and the UV samples in the eyes, including the small catchlights.
  const soleY = position.getMin([])[1];
  const brushAnchors = brushSilhouetteAnchors();
  for (let i = 0; i < locks.length; i++) {
    if (positions[i * 3 + 1] <= soleY + 0.002) locks[i] = 1;
    if (Math.abs(Math.abs(positions[3 * i]) - .248) < .064 &&
      Math.abs(positions[3 * i + 1] - 1.92) < .066 && positions[3 * i + 2] > .5) locks[i] = 1;
    const x = positions[3 * i], y = positions[3 * i + 1], z = positions[3 * i + 2];
    if (palette && Math.abs(Math.abs(x) - 0.601) < 0.081 && Math.abs(y - 2.46) < 0.097 && z > 0) locks[i] = 1;
    if (palette && z < -0.49 && brushAnchors.has(brushVertexKey(x, y, z))) locks[i] = 1;
  }
  // The visitor now rocks from the heel onto the toe. Lock the low points of
  // that curved contact surface in every sampled pitch on both hind paws.
  for (const side of [-1, 1]) {
    const pad = [];
    for (let i = 0; i < locks.length; i++) {
      if (positions[3 * i + 1] < soleY + .14 && positions[3 * i] * side > .05) pad.push(i);
    }
    for (let degrees = -30; degrees <= 64; degrees += 2) {
      const angle = degrees * Math.PI / 180;
      const height = i => Math.cos(angle) * positions[3 * i + 1] - Math.sin(angle) * positions[3 * i + 2];
      const floor = Math.min(...pad.map(height));
      for (const i of pad) if (height(i) <= floor + .00025) locks[i] = 1;
    }
  }
  const indices = Uint32Array.from(primitive.getIndices().getArray());
  const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
    indices, positions, 3, primitive.getAttribute("TEXCOORD_0").getArray(), 2,
    palette ? [.65, .65] : [.1, .1], locks, Math.floor(indices.length * ratio / 3) * 3, error, palette ? ["Permissive"] : [],
  );
  primitive.getIndices().setArray(reduced);
  compactPrimitive(primitive);
  return document;
}

function validateVisitorLod(original, result, ratio) {
  const { json } = result;
  validatePlayerLod(original.json, result, original.json.nodes.find(n => n.mesh === 0).name);
  const primitive = json.meshes[0].primitives[0];
  const used = new Set([...Object.values(primitive.attributes), primitive.indices, json.skins[0].inverseBindMatrices]);
  if (json.accessors.length !== used.size || json.animations || json.materials || json.images || json.textures ||
      triangles(json) > Math.ceil(triangles(original.json) * (ratio + 0.04))) {
    throw new Error("Visitor LOD exceeded its geometry budget or retained shading/animation assets.");
  }
  const bindMatrices = (doc) => accessorInfo(doc, doc.json.skins[0].inverseBindMatrices);
  const before = bindMatrices(original), after = bindMatrices(result);
  for (let joint = 0; joint < before.accessor.count; joint++) {
    for (let component = 0; component < 16; component++) {
      if (readComponent(before, joint, component) !== readComponent(after, joint, component)) {
        throw new Error("Visitor LOD changed inverse bind matrices.");
      }
    }
  }
}

export async function buildVisitorLods(sourceFile, output) {
  const stem = basename(sourceFile, ".glb");
  const original = readGlb(sourceFile);
  const io = new NodeIO().registerExtensions([KHRMaterialsSpecular]);
  const scratch = mkdtempSync(join(tmpdir(), "visitor-lods-"));
  const version = createHash("sha256").update(original.glb).digest("hex").slice(0, 12);
  const urls = { near: `/models/player/${stem}.glb?v=${version}` };
  const outputs = [{ source: sourceFile, url: "/" + basename(sourceFile) }];
  try {
    await MeshoptSimplifier.ready;
    for (const level of levels) {
      const fileName = `${stem}-${level.name}.glb`;
      const staged = join(scratch, fileName);
      const document = await reduceGeometry(io, original.glb, level);
      await io.write(staged, document);
      const result = readGlb(staged);
      validateVisitorLod(original, result, level.ratio);
      const hash = createHash("sha256").update(result.glb).digest("hex").slice(0, 12);
      urls[level.name] = `/models/player/${fileName}?v=${hash}`;
      outputs.push({ source: staged, url: "/" + fileName });
      console.log(`${stem} ${level.name} · ${triangles(result.json)} triangles · ${result.glb.length} bytes`);
    }
    publishAssetSet(output, outputs);
    writeFileAtomic(sourcePath("src/constants/visitorLods.json"), JSON.stringify(urls, null, 2) + "\n");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
