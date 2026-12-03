import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { Box3, Vector3 } from "three";
import { oldCherry, landmarkFlowerAtlas } from "../assets/scenery/source/old-cherry.mjs";
import { forestBark } from "../assets/scenery/source/forest-surfaces.mjs";
import { assetPath, manifest, sourcePath } from "./lib/assets.mjs";
import { readGlb, writeFileAtomic } from "./lib/glb.mjs";

const require = createRequire(createRequire(import.meta.url).resolve("@gltf-transform/cli"));
const { Document, NodeIO } = require("@gltf-transform/core");
const { EXTMeshoptCompression, KHRMeshQuantization, EXTTextureWebP } = require("@gltf-transform/extensions");
const { quantize, reorder } = require("@gltf-transform/functions");
const { MeshoptEncoder } = require("meshoptimizer");
const sharp = require("sharp");
const doc = new Document(),
  buffer = doc.createBuffer();
const scene = doc.createScene("Old flowering cherry");
doc.getRoot().setDefaultScene(scene);

const tree = oldCherry();
const bounds = new Box3();
for (const part of Object.values(tree)) {
  for (let i = 0; i < part.position.length; i += 3)
    bounds.expandByPoint(new Vector3().fromArray(part.position, i));
}

// The original hero model is centered halfway up its crown. Fit the new one to
// its authored envelope and keep the trunk on the placement's X/Z ground anchor.
const { json } = readGlb(sourcePath(manifest.scenery.tree.source));
const original = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
const fittedScale = (value, axis) => {
  if (axis === 1) return (original.max[1] - original.min[1]) / (bounds.max.y - bounds.min.y);
  const positive = value >= 0;
  return (
    (positive ? original.max : original.min)[axis] / (positive ? bounds.max : bounds.min).getComponent(axis)
  );
};
function attr(type, array, normalized = false) {
  return doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized);
}
const compress = (svg) =>
  sharp(Buffer.from(svg)).webp({ quality: 85, alphaQuality: 100, effort: 6 }).toBuffer();

for (const [name, mesh] of Object.entries(tree)) {
  const petals = name === "Flowers";
  const texture = doc
    .createTexture(petals ? "Prunus flower sprays" : "Aged cherry bark")
    .setImage(await compress(petals ? landmarkFlowerAtlas() : forestBark(true)))
    .setMimeType("image/webp");
  const material = doc
    .createMaterial(name)
    .setBaseColorTexture(texture)
    .setMetallicFactor(0)
    .setRoughnessFactor(petals ? 0.91 : 0.96);
  if (petals)
    material
      .setDoubleSided(true)
      .setAlphaMode("MASK")
      .setAlphaCutoff(0.32)
      .setEmissiveFactor([0.092, 0.048, 0.043]);
  const normal = new Vector3();
  for (let i = 0; i < mesh.position.length; i += 3) {
    normal.fromArray(mesh.normal, i);
    for (let axis = 0; axis < 3; axis++) {
      const value = mesh.position[i + axis],
        scale = fittedScale(value, axis);
      const position = axis === 1 ? original.min[1] + (value - bounds.min.y) * scale : value * scale;
      mesh.position[i + axis] = Math.round(position * 32768) / 32768;
      normal.setComponent(axis, normal.getComponent(axis) / scale);
    }
    normal.normalize().toArray(mesh.normal, i);
  }
  const primitive = doc
    .createPrimitive()
    .setMaterial(material)
    .setAttribute("POSITION", attr("VEC3", Float32Array.from(mesh.position)))
    .setAttribute("NORMAL", attr("VEC3", Float32Array.from(mesh.normal)))
    .setAttribute(
      "TEXCOORD_0",
      attr(
        "VEC2",
        Float32Array.from(mesh.uv, (v) => Math.round(v * 1024) / 1024),
      ),
    )
    .setAttribute("COLOR_0", attr("VEC3", Uint8Array.from(mesh.color), true))
    .setIndices(attr("SCALAR", Uint16Array.from(mesh.index)));
  const label = "OldCherry" + name;
  scene.addChild(doc.createNode(label).setMesh(doc.createMesh(label).addPrimitive(primitive)));
  console.log(label + " · " + mesh.index.length / 3 + " triangles");
}
await MeshoptEncoder.ready;
await doc.transform(
  quantize({ quantizePosition: 14, quantizeNormal: 8 }),
  reorder({ encoder: MeshoptEncoder }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true);
doc.createExtension(EXTTextureWebP).setRequired(true);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, EXTTextureWebP])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const file = assetPath(manifest.scenery.tree.url);
mkdirSync(dirname(file), { recursive: true });
const output = await io.writeBinary(doc);
writeFileAtomic(file, output);
console.log(file + " · " + (output.byteLength / 1024).toFixed(0) + " KiB");
