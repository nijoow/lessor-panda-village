import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { Raycaster, Vector3 } from "three";
import urls from "../../src/constants/visitorLods.json" with { type: "json" };
import assets from "../../src/constants/assets.json" with { type: "json" };
import { brushFrame } from "../visitor/classic-body.mjs";
import { readGlb } from "../lib/glb.mjs";
import { loadPlayerRig } from "./helpers/player-contacts.mjs";

const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));
const near = readGlb(new URL("../../public" + urls.near.split("?")[0], import.meta.url));
const { json, bin } = near;
const primitive = json.meshes[0].primitives[0];
const material = json.materials[primitive.material];
async function decode(texture) {
  const source = json.textures[texture.index].source;
  const view = json.bufferViews[json.images[source].bufferView];
  return sharp(bin.subarray(view.byteOffset, view.byteOffset + view.byteLength))
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
}
const [atlas, roughness] = await Promise.all([
  decode(material.pbrMetallicRoughness.baseColorTexture),
  decode(material.pbrMetallicRoughness.metallicRoughnessTexture),
]);

function sampleSurface(mesh, origin, direction, image = atlas) {
  const hit = new Raycaster(origin, direction).intersectObject(mesh)[0];
  assert.ok(hit, `visible surface at ${origin.toArray()}`);
  const { width, height, channels } = image.info;
  const i = (Math.floor(hit.uv.y * height) * width + Math.floor(hit.uv.x * width)) * channels;
  return image.data.subarray(i, i + 3);
}

for (const [detail, url] of Object.entries(urls)) {
  test(`the ${detail} visitor shows the classic red kerchief, white mask and circular eyes only on its face`, async () => {
    assert.equal(json.asset.extras.visitorSource, "classic-plush");
    assert.equal(json.asset.extras.headSource, assets.player.sources.base);
    assert.equal(json.meshes.length, 1);
    assert.equal(json.materials.length, 1);
    const { scene } = await loadPlayerRig(url);
    const mesh = scene.getObjectByName("ClassicVisitorBody");
    scene.updateMatrixWorld(true);
    function sample(x, y, side = 1) {
      return sampleSurface(mesh, new Vector3(x, y, 10 * side), new Vector3(0, 0, -side));
    }
    const ivory = ([r, g, b]) => r > 195 && g > 185 && b > 160;
    for (const s of [-1, 1]) {
      const eye = sample(s * 0.248, 1.800);
      assert.ok(Math.max(...eye) < 80, "original dark round eye");
      const rear = sample(s * 0.248, 1.800, -1);
      assert.ok(rear[0] > 175 && rear[0] > rear[1] + 58, "orange nape occludes the eye");
      assert.ok(ivory(sample(s * 0.527, 1.650)), "white cheek mask");
      const stripe = sample(s * 0.356, 1.610);
      assert.ok(stripe[0] > stripe[1] + 35 && stripe[1] < 85, "dark curved band beside the muzzle");
      assert.ok(ivory(sample(s * 0.210, 2.030)), "original feathery brow");
      assert.ok(ivory(sample(s * 0.661, 2.490)), "ivory ear rim");
      assert.ok(sample(s * 0.601, 2.340)[0] < 165, "dark ear cup");
      assert.ok(ivory(sample(s * 0.248 - 0.016, 1.830)), "small offset eye catchlight");
    }
    assert.ok(Math.max(...sample(0, 1.630)) < 85, "dark nose on the white muzzle");
    assert.ok(ivory(sample(0.150, 1.550)), "rounded white muzzle");
    const smile = sample(0.040, 1.500);
    assert.ok(smile[0] < 145 && smile[1] < 105, "short, parted mouth");
    // Reference profile at the neck height of the plush body. A painted face
    // on the flatter replacement head would miss the projecting nose and lips.
    for (const [x, y, depth] of [[0, 1.630, 0.859], [0.040, 1.500, 0.803], [0.248, 1.800, 0.651]]) {
      const hit = new Raycaster(new Vector3(x, y, 5), new Vector3(0, 0, -1)).intersectObject(mesh)[0];
      assert.ok(hit && Math.abs(hit.point.z - depth) < 0.020, `original profile at ${x}, ${y}`);
    }
    const scarf = sample(0, 1.065);
    assert.ok(scarf[0] > 150 && scarf[0] > 2.4 * scarf[1], "red triangular neckerchief");
  });

  test(`the ${detail} visitor keeps its shared tail pigments, iris and satin nose on the rendered surfaces`, async () => {
    const { scene } = await loadPlayerRig(url);
    const mesh = scene.getObjectByName("ClassicVisitorBody");
    scene.updateMatrixWorld(true);
    const front = (x, y, image) => sampleSurface(mesh, new Vector3(x, y, 5), new Vector3(0, 0, -1), image);
    const chest = front(0.20, 0.84), forehead = front(0, 2.16);
    for (const [t, target] of [[0.43, forehead], [0.58, chest], [0.74, forehead], [0.87, chest], [0.96, forehead]]) {
      const { center, across } = brushFrame(t);
      const ring = sampleSurface(mesh, center.addScaledVector(across, 2.5), across.negate());
      assert.ok(target.every((c, k) => Math.abs(c - ring[k]) <= 15), `tail pigment at ${t}: ${ring} vs ${target}`);
    }
    const pupil = front(0.248, 1.800), iris = front(0.248, 1.754);
    assert.ok(iris[0] > pupil[0] + 18 && iris[0] > iris[2] + 17, "warm lower edge of the original eye");
    const noseFinish = front(0, 1.630, roughness)[1];
    for (const s of [-1, 1]) {
      const eyeFinish = front(s * 0.248, 1.800, roughness)[1];
      assert.ok(eyeFinish + 32 < noseFinish && noseFinish + 58 < front(s * 0.527, 1.650, roughness)[1],
        "glossy eye, satin nose and matte cheek");
    }
  });
}
