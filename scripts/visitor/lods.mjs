import { createHash } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { brushFrame, isSeatContact } from "./classic-body.mjs";
import { bibCenterY, kerchiefUV } from "./classic-atlas.mjs";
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
  { name: "far", ratio: 0.12, error: 0.045 },
];

// Extreme collapses can leave two opposing copies of one triangle along
// a crease. Cancel those zero-volume fins before compacting the far mesh.
function removeFoldovers(indices) {
  const faces = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.subarray(i, i + 3);
    const start = triangle.indexOf(Math.min(...triangle));
    const a = triangle[start], b = triangle[(start + 1) % 3], c = triangle[(start + 2) % 3];
    if (!faces.delete([a, c, b].join())) faces.set([a, b, c].join(), triangle);
  }
  const result = new Uint32Array(3 * faces.size);
  let offset = 0;
  for (const triangle of faces.values()) {
    result.set(triangle, offset);
    offset += 3;
  }
  return result;
}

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
  const uvs = primitive.getAttribute("TEXCOORD_0").getArray();
  const locks = new Uint8Array(position.getCount());
  const indicesByJoint = new Map();
  const joints = primitive.getAttribute("JOINTS_0").getArray(), weights = primitive.getAttribute("WEIGHTS_0").getArray();
  // Retain the support pads and the UV samples in the eyes, including the small catchlights.
  const soleY = position.getMin([])[1];
  // The upper and lower edges are close enough to collapse into each other
  // at distance. Retain a sample of both around the complete wrap.
  const wrapEdges = [.065, .81].map(v => kerchiefUV(v, 0)[0]);
  for (let i = 0; i < locks.length; i++) {
    if (positions[i * 3 + 1] <= soleY + 0.002) locks[i] = 1;
    const x = positions[3*i], y = positions[3*i+1], z = positions[3*i+2];
    if (isSeatContact(x, y, z)) locks[i] = 1;
    // Pin the front of each small pad and the skin beneath it. Otherwise
    // simplification can sink the entire print into the mitten.
    if (!far && Math.abs(x) > .55 && uvs[2*i+1] > .285 && uvs[2*i+1] < .29) locks[i] = 1;
    // Preserve the lifted arch separately from the ankle and toe. A
    // single long edge here can merge the legs again at a distance.
    if (z > -.125 && z < -.062) {
      if (y > .24 && y < .30 && (Math.abs(x) < .12 || Math.abs(x) > .38)) locks[i] = 1;
      if (Math.abs(y - .125) < .01 && Math.abs(x) > .45) locks[i] = 1;
    }
    if (Math.abs(x) < .07 && Math.abs(z) < .09 && y > .375 && y < .46) locks[i] = 1;
    // Restrict the torso locks to the coat tile, away from the folds.
    const coat = uvs[2*i] > .875 && uvs[2*i+1] > .285 && uvs[2*i+1] < .425;
    // Protect lower rib and haunch extrema against a long diagonal
    // flattening the outer silhouette on either reduced mesh.
    if (coat && Math.abs(z) < .045 && Math.abs(x) > .40 &&
        (Math.abs(y - .92) < .044 || Math.abs(y - .535) < .038 || Math.abs(y - .715) < .089)) locks[i] = 1;
    // The shoulder ring supports the scarf on both reduced meshes.
    if (coat && Math.abs(y - 1.255) < .025 && Math.hypot(x, z + .018) < .49) locks[i] = 1;
    if (far && uvs[2*i+1] > .427 && wrapEdges.some(u => Math.abs(uvs[2*i] - u) < .00001)) {
      const sector = Math.atan2(x, z + .018) * 7 / Math.PI;
      if (Math.abs(sector - Math.round(sector)) < .01) locks[i] = 1;
    }
    // Preserve the red tip at the chest and the gather above the knot.
    if (far && z > .4 && y < 1.15 && Math.abs(x) < .09 && uvs[2*i+1] > .427) locks[i] = 1;
    if (far && z < -.41 && z > -.56 && Math.abs(x) < .42 && Math.abs(y - 1.19) < .004) locks[i] = 1;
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
  // A plain-colored forearm still needs vertices driven by its own joint after decimation.
  for (const { vertices } of indicesByJoint.values()) for (const i of vertices) locks[i]=1;
  if (far) {
    // Preserve the fold down the middle of the belly and the top of
    // its UV chart, even when the coat is only a handful of triangles.
    for (const [x, dy] of [[0,-.28],[0,0],[0,.28],[-.22,.30],[.22,.30],[-.28,.04],[.28,.04]]) {
      const y = bibCenterY + dy;
      let best = Infinity, chosen = -1;
      for (let i=0; i<locks.length; i++) {
        if (uvs[2*i] < .935 || uvs[2*i+1] > .425 || positions[3*i+2] < .21) continue;
        const error = (positions[3*i] - x)**2 + (positions[3*i+1] - y)**2;
        if (error < best) { best = error; chosen = i; }
      }
      if (chosen >= 0) locks[chosen] = 1;
    }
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
      for (const i of pad) if (height(i) <= floor + .00005) locks[i] = 1;
    }
  }
  const indices = Uint32Array.from(primitive.getIndices().getArray());
  // The scan is the final, disjoint island. Keep the approved head
  // triangulations independent of error-driven simplification of the suit.
  const start = uvs.findIndex((value,i) => !(i%2) && value < .875) / 2;
  const keys = [];
  for (let i=start; i<position.getCount(); i++) {
    keys.push(["POSITION","NORMAL","TEXCOORD_0","JOINTS_0","WEIGHTS_0"]
      .flatMap(k => primitive.getAttribute(k).getElement(i,[])).join(","));
  }
  if (createHash("sha256").update(keys.join(";")).digest("hex") !==
      "7a3873510e5e747ff948af0b650c245cdd567471283ca2a276c99e51b9141ec3")
    throw Error("Visitor scan changed: check head correspondence before reduction");
  const template = readFileSync(new URL("./head-" + name + ".bin", import.meta.url));
  const head = Uint32Array.from({length:template.length/2}, (_,i) => start + template.readUInt16LE(i*2));
  const torso = indices.filter(i => i < start);
  const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
    torso, positions, 3, uvs, 2,
    far ? [.22, .22] : [.1, .1], locks, Math.floor(indices.length * ratio / 3) * 3 - head.length, error, far ? ["Regularize"] : [],
  );
  primitive.getIndices().setArray(Uint32Array.from([...(far ? removeFoldovers(reduced) : reduced), ...head]));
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
