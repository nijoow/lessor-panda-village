import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { brushFrame } from "./classic-body.mjs";
import { headSeatOffset } from "./classic-head.mjs";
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
  { name: "far", ratio: 0.105, error: 0.045 },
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
  // Keep the authored UVs. The distant players reuse the original face UVs, tail rings and finish map.
  const far = name === "far";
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
  const indicesByJoint = new Map();
  const joints = primitive.getAttribute("JOINTS_0").getArray(), weights = primitive.getAttribute("WEIGHTS_0").getArray();
  // Retain the support pads and the UV samples in the eyes, including the small catchlights.
  const soleY = position.getMin([])[1];
  for (let i = 0; i < locks.length; i++) {
    if (positions[i * 3 + 1] <= soleY + 0.002) locks[i] = 1;
    const x = positions[3*i], y = positions[3*i+1], z = positions[3*i+2];
    // The inner toe grooves must remain distinct when the sole is reduced to a few rings.
    if (far && y < soleY+0.078 && Math.abs(Math.abs(x)-0.266)<0.068 && z>0.020 && z<0.122) locks[i] = 1;
    // Support the upper rib cage under the scarf as well as the outer silhouette.
    if (far && Math.abs(y-1.255)<0.011 && Math.hypot(x,z+0.018)<0.49) locks[i] = 1;
    for (let k=0; k<4; k++) {
      const w=weights[4*i+k], joint=joints[4*i+k];
      if (!w) continue;
      if (!indicesByJoint.has(joint)) indicesByJoint.set(joint, { scores: Array(6).fill(-Infinity), vertices: Array(6) });
      const { scores, vertices }=indicesByJoint.get(joint);
      for (let axis=0; axis<6; axis++) {
        const score=w+0.018*positions[3*i+(axis>>1)]*(axis%2 ? -1 : 1);
        if (score>scores[axis]) { scores[axis]=score; vertices[axis]=i; }
      }
    }
  }
  // Sample a few landmarks on the front of the original scan. Locking whole
  // UV islands here would spend the distant mesh budget on just the eyes.
  const faceLandmarks = [[0, 1.753, 0.86], [0, 1.636, 0.812]];
  for (const side of [-1, 1]) {
    const cx = side * 0.248;
    faceLandmarks.push([cx, 1.923, 0.651], [cx - 0.016, 1.950, 0.644],
      [cx, 1.873, 0.645], [cx - 0.054, 1.919, 0.628], [cx + 0.054, 1.919, 0.628],
      [side * 0.047, 1.620, 0.803], [side * 0.084, 1.643, 0.791], [side * 0.050, 1.764, 0.846]);
  }
  for (const [x, y, z] of faceLandmarks) {
    let nearest = 0, best = Infinity;
    for (let i = 0; i < locks.length; i++) {
      const error = (positions[3*i] - x)**2 + (positions[3*i+1] - (y + headSeatOffset))**2 + (positions[3*i+2] - z)**2;
      if (error < best) { best = error; nearest = i; }
    }
    locks[nearest] = 1;
  }
  // A plain-colored forearm still needs vertices driven by its own joint after decimation.
  for (const { vertices } of indicesByJoint.values()) for (const i of vertices) locks[i]=1;
  if (far) {
    // Keep a few points around each cross-section of the welded brush, including the root.
    for (const t of [0.21,0.32,0.44,0.55,0.66,0.77,0.87,0.92,0.955,0.978,0.99]) {
      const { center, tangent, across, up } = brushFrame(t);
      const best = Array(12).fill(Infinity), chosen = Array(12).fill(-1);
      for (let i=0; i<locks.length; i++) {
        const x=positions[3*i]-center.x, y=positions[3*i+1]-center.y, z=positions[3*i+2]-center.z;
        const along=x*tangent.x+y*tangent.y+z*tangent.z, distance=Math.hypot(x,y,z);
        if (Math.abs(along)>0.06 || distance>0.42 || distance<0.048) continue;
        const angle=Math.atan2(x*up.x+y*up.y+z*up.z,x*across.x+y*across.y+z*across.z);
        const spacing=Math.PI/6, sector=Math.round(angle/spacing), slot=(sector+12)%12;
        const error=Math.abs(along)+0.25*Math.abs(angle-sector*spacing);
        if (error<best[slot]) { best[slot]=error; chosen[slot]=i; }
      }
      for (const i of chosen) if (i>=0) locks[i]=1;
    }
  }
  // The visitor now rocks from the heel onto the toe. Lock the low points of
  // that curved contact surface in every sampled pitch on both hind paws.
  for (const side of [-1, 1]) {
    const pad = [];
    for (let i = 0; i < locks.length; i++) {
      if (positions[3 * i + 1] < soleY + .14 && positions[3 * i] * side > .05) pad.push(i);
    }
    if (far) {
      // Support the sides of the round pad as well as its rolling center line.
      for (const x of [0.17,0.36]) for (const z of [-0.25,-0.16,-0.07,0.03,0.075]) {
        let nearest = -1, best = Infinity;
        for (const i of pad) {
          const distance = (positions[3*i]-side*x)**2 + (positions[3*i+2]-z)**2 + (positions[3*i+1]-soleY)**2;
          if (distance<best) { nearest=i; best=distance; }
        }
        if (nearest>=0) locks[nearest]=1;
      }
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
    far ? [.22, .22] : [.1, .1], locks, Math.floor(indices.length * ratio / 3) * 3, error, far ? ["Regularize"] : [],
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
