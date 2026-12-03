/** Bake the four ordinary orchard and evergreen forms with both distance levels. */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { modelCherry } from "../assets/scenery/source/village-cherry.mjs";
import { modelConifer, cedarNeedleAtlas } from "../assets/scenery/source/village-conifer.mjs";
import { forestBark, cherryFlowerAtlas } from "../assets/scenery/source/forest-surfaces.mjs";
import { assetPath, manifest } from "./lib/assets.mjs";
import { writeFileAtomic } from "./lib/glb.mjs";

const require = createRequire(createRequire(import.meta.url).resolve("@gltf-transform/cli"));
const { Document, NodeIO } = require("@gltf-transform/core");
const { EXTMeshoptCompression, KHRMeshQuantization } = require("@gltf-transform/extensions");
const { quantize, reorder } = require("@gltf-transform/functions");
const { MeshoptEncoder } = require("meshoptimizer");
const sharp = require("sharp");
const doc = new Document(), buffer = doc.createBuffer();

async function paint(name, svg, cutout = false) {
  const png = await sharp(Buffer.from(svg)).png({ palette: true, colours: 160 }).toBuffer();
  const texture = doc.createTexture(name).setImage(png).setMimeType("image/png");
  const mat = doc.createMaterial(name).setBaseColorTexture(texture).setDoubleSided(cutout)
    .setMetallicFactor(0).setRoughnessFactor(.95);
  if (cutout) mat.setAlphaMode("MASK").setAlphaCutoff(.36);
  return mat;
}
const orchard = {
  Wood: await paint("Silver cherry lenticels", forestBark(true)),
  Foliage: await paint("Five petal blossoms", cherryFlowerAtlas(), true),
};
const evergreen = {
  Wood: await paint("Cedar bark plates", forestBark(false)),
  Foliage: await paint("Cedar needle fans", cedarNeedleAtlas(), true),
};

function attribute(type, array, normalized = false) {
  return doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized);
}
const snapped = a => Float32Array.from(a, n => Math.round(n * 4096) / 4096);
for (const distant of [false, true]) {
  const suffix = distant ? "Far" : "";
  const scene = doc.createScene(distant ? "Distant orchard and evergreens" : "Village orchard and evergreens");
  if (!distant) doc.getRoot().setDefaultScene(scene);
  let treeIndex = 0;
  for (const [species, model, materials] of [["cherry", modelCherry, orchard], ["pine", modelConifer, evergreen]]) {
    for (const form of manifest.forest[species].forms) {
      const tree = doc.createNode(form + suffix).setTranslation([(treeIndex++ - 1.5) * 6, 0, 0]);
      scene.addChild(tree);
      for (const [part, g] of Object.entries(model(form, distant))) {
        const name = form + part + suffix;
        const primitive = doc.createPrimitive().setMaterial(materials[part])
          .setAttribute("POSITION", attribute("VEC3", snapped(g.position)))
          .setAttribute("NORMAL", attribute("VEC3", Float32Array.from(g.normal)))
          .setAttribute("TEXCOORD_0", attribute("VEC2", snapped(g.uv)))
          .setAttribute("COLOR_0", attribute("VEC3", Uint8Array.from(g.color), true))
          .setIndices(attribute("SCALAR", g.position.length / 3 < 65536 ? Uint16Array.from(g.index) : Uint32Array.from(g.index)));
        tree.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)));
        console.log(name + " · " + g.index.length / 3 + " triangles");
      }
    }
  }
}
await MeshoptEncoder.ready;
await doc.transform(quantize({pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: 8}), reorder({encoder: MeshoptEncoder}));
doc.createExtension(EXTMeshoptCompression).setRequired(true);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const output = assetPath(manifest.forest.url);
mkdirSync(dirname(output), { recursive: true });
const bytes = await io.writeBinary(doc);
writeFileAtomic(output, bytes);
console.log(output + " · " + (bytes.length / 1024).toFixed(0) + " KiB");
