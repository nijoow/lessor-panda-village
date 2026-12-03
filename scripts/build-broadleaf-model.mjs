/** Bake the two village zelkovas, including their painted bark and leaf surfaces. */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { modelZelkova } from "../assets/scenery/source/zelkova.mjs";
import { assetPath, manifest } from "./lib/assets.mjs";
import { writeFileAtomic } from "./lib/glb.mjs";

const require = createRequire(import.meta.url);
const sceneryRequire = createRequire(require.resolve("@gltf-transform/cli"));
const { Document, NodeIO } = sceneryRequire("@gltf-transform/core");
const { EXTMeshoptCompression, KHRMeshQuantization } = sceneryRequire("@gltf-transform/extensions");
const { quantize, reorder } = sceneryRequire("@gltf-transform/functions");
const { MeshoptEncoder } = sceneryRequire("meshoptimizer");
const sharp = sceneryRequire("sharp");
const doc = new Document(), buffer = doc.createBuffer();

// The trunk wraps horizontally; copy each painted mark across the tile boundaries.
function barkTile() {
  let seed = 842;
  const rand = (min, max) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return min + (max - min) * seed / 4294967296;
  };
  const strokes = [];
  for (let i = 0; i < 135; i++) {
    const x = rand(0, 256), y = rand(0, 512), w = rand(1.1, 4.1), h = rand(15, 92);
    const curl = rand(-10, 10), taper = rand(1, 5);
    const d = 'M ' + x + ' ' + y + ' q ' + (-w - curl) + ' ' + h * .33 + ' ' + curl + ' ' + h +
      ' q ' + (-curl + taper) + ' ' + (-h * .68) + ' ' + (-curl) + ' ' + (-h) + ' Z';
    const palette = ["#644c3a", "#9b805f", "#b09370", "#80694e", "#706446", "#c0a382"];
    strokes.push('<path fill="' + palette[i % palette.length] + '" opacity=".57" d="' + d + '"/>');
  }
  for (let i = 0; i < 5; i++) {
    const x = rand(0, 256), y = rand(0, 512);
    strokes.push('<g transform="translate(' + x + ' ' + y + ') rotate(12)">' +
      '<path d="M0 -17 Q-1 -9 -5 -5 Q-10 4 -2 10 Q2 14 2 19 Q4 7 6 4 Q9 -3 4 -7 Z" fill="none" stroke="#b39975" stroke-width="1.8"/>' +
      '<path d="M0 -8 Q-6 -1 -2 4 Q1 7 3 4 Q6 0 0 -8Z" fill="#715a44"/></g>');
  }
  for (let i = 0; i < 155; i++) {
    const x = rand(0, 256), y = rand(0, 512), w = rand(1, 6);
    strokes.push('<path d="M' + x + ' ' + y + 'q' + w + ' -1 ' + w * 1.8 + ' -1.4" fill="none" stroke="' +
      (i % 3 ? "#d1b995" : "#534637") + '" stroke-linecap="round" stroke-width="' + rand(.6, 1.7) + '" opacity=".65"/>');
  }
  const copies = [];
  for (const x of [-256, 0, 256]) for (const y of [-512, 0, 512])
    copies.push('<use href="#marks" xlink:href="#marks" x="' + x + '" y="' + y + '"/>');
  return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="256" height="512">' +
    '<rect width="256" height="512" fill="#937758"/><defs><g id="marks">' + strokes.join("") + '</g></defs>' +
    copies.join("") + '</svg>';
}

function leafAtlas() {
  const palettes = [
    ["#305944", "#5f8c56", "#98b275"], ["#42734b", "#86a951", "#bace7b"],
    ["#749646", "#b3bf5a", "#ded98b"], ["#426f58", "#78a16d", "#b0c887"],
  ];
  const tiles = palettes.map(([base, edge, vein], i) => {
    // Follow the folded mesh envelope, cutting only the scallops and tapered shoulders.
    const outline = ["M64 122"];
    for (const sign of [-1, 1]) {
      const steps = Array.from({ length: 19 }, (_, j) => (j + 1) / 20);
      if (sign === 1) steps.reverse();
      for (const t of steps) {
        const side = Math.sin(Math.PI * t) ** .93 * (1.02 - .31 * t);
        const breadth = Math.min(side, t * 3.0, (1 - t) * 2.2);
        const x = 64 + sign * (55 * breadth + (Math.round(t * 20) % 2 ? 1.75 : -.72));
        outline.push('L' + x.toFixed(2) + ' ' + (122 - 116 * t + (sign < 0 ? 1 : -1) * breadth).toFixed(2));
      }
      if (sign < 0) outline.push("L64 6");
    }
    outline.push("Z");
    const ribs = [];
    for (let j = 0; j < 6; j++) {
      const y = 29 + j * 15, width = (22 + 22 * Math.sin(j / 5 * Math.PI));
      for (const sign of [-1, 1]) ribs.push('<path d="M64 ' + y + 'q' + sign * width * .48 +
        ' -4 ' + sign * width + ' -23" fill="none" stroke="' + vein + '" opacity=".63" stroke-width="1.05"/>');
    }
    return '<svg x="' + i % 2 * 128 + '" y="' + Math.floor(i / 2) * 128 + '" width="128" height="128">' +
      '<defs><linearGradient id="wash' + i + '" x2=".66" y2="1" gradientUnits="objectBoundingBox">' +
      '<stop stop-color="' + edge + '"/><stop offset="1" stop-color="' + base + '"/></linearGradient></defs>' +
      '<defs><clipPath id="leaf' + i + '"><path d="' + outline.join(" ") + '"/></clipPath></defs>' +
      '<rect width="128" height="128" fill="' + edge + '" opacity=".02"/><g clip-path="url(#leaf' + i + ')">' +
      '<rect width="128" height="128" fill="url(#wash' + i + ')"/>' +
      '<path d="M64 0 Q59 47 64 127 H128 V0 Z" fill="' + edge + '" opacity=".20"/>' + ribs.join("") +
      '<path d="M64 124 Q60 63 64 5" fill="none" stroke="' + vein + '" stroke-width="1.8" opacity=".78"/></g></svg>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">' + tiles.join("") + '</svg>';
}

async function material(name, svg, doubleSided) {
  const png = await sharp(Buffer.from(svg)).png({ palette: true, colours: 128 }).toBuffer();
  const texture = doc.createTexture(name).setImage(png).setMimeType("image/png");
  const result = doc.createMaterial(name).setBaseColorTexture(texture).setDoubleSided(doubleSided)
    .setMetallicFactor(0).setRoughnessFactor(.93);
  if (doubleSided) result.setAlphaMode("MASK").setAlphaCutoff(.36);
  return result;
}

const materials = {
  Wood: await material("Weathered elm bark", barkTile(), false),
  Foliage: await material("Summer leaf veins", leafAtlas(), true),
};
function attribute(type, array, normalized = false) {
  return doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized);
}
// Keep positions at 0.24 mm precision in local metres. Both LODs use the exact same instance transform.
const snapped = values => Float32Array.from(values, v => Math.round(v * 4096) / 4096);
for (const distant of [false, true]) {
  const suffix = distant ? "Far" : "";
  const scene = doc.createScene(distant ? "Distant grove" : "Village zelkovas");
  if (!distant) doc.getRoot().setDefaultScene(scene);
  for (const [i, form] of manifest.broadleaf.forms.entries()) {
    const tree = doc.createNode(form + suffix).setTranslation([i ? 3 : -3, 0, 0]);
    scene.addChild(tree);
    for (const [part, geometry] of Object.entries(modelZelkova(form, distant))) {
      const name = form + part + suffix;
      const primitive = doc.createPrimitive().setMaterial(materials[part])
        .setAttribute("POSITION", attribute("VEC3", snapped(geometry.position)))
        .setAttribute("NORMAL", attribute("VEC3", new Float32Array(geometry.normal)))
        .setAttribute("TEXCOORD_0", attribute("VEC2", snapped(geometry.uv)))
        .setAttribute("COLOR_0", attribute("VEC3", new Uint8Array(geometry.color), true))
        .setIndices(attribute("SCALAR", new Uint16Array(geometry.index)));
      tree.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)));
      console.log(name + " · " + geometry.index.length / 3 + " triangles");
    }
  }
}
await MeshoptEncoder.ready;
await doc.transform(quantize({pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: 8}), reorder({encoder: MeshoptEncoder}));
doc.createExtension(EXTMeshoptCompression).setRequired(true);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const output = assetPath(manifest.broadleaf.url);
mkdirSync(dirname(output), { recursive: true });
const bytes = await io.writeBinary(doc);
writeFileAtomic(output, bytes);
console.log(output + " · " + (bytes.length / 1024).toFixed(0) + " KiB");
