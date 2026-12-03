import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { Raycaster, Vector3 } from "three";
import urls from "../../src/constants/visitorLods.json" with { type: "json" };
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
      const eye = sample(s * 0.229, 1.778);
      assert.ok(Math.max(...eye) < 110, "espresso bead eye");
      const rear = sample(s * 0.229, 1.778, -1);
      assert.ok(rear[0] > 164 && rear[0] > rear[1] + 58, "ginger rear fur occludes the eye");
      assert.ok(ivory(sample(s * 0.53, 1.635)), "white cheek mask");
      const stripe = sample(s * 0.347, 1.51);
      assert.ok(stripe[0] > stripe[1]+50 && stripe[1] < 155, "ginger fur separates muzzle and cheek");
      assert.ok(ivory(sample(s * 0.236, 1.992)), "white brow");
      assert.ok(ivory(sample(s * 0.584, 2.543)), "white ear piping");
      assert.ok(sample(s * 0.525, 2.386)[0] < 165, "dark ear cup");
      if (detail !== "far") assert.ok(ivory(sample(s * 0.229 - 0.018, 1.803)), "small offset eye catchlight");
    }
    assert.ok(Math.max(...sample(0, 1.667)) < 95, "a dark nose on the white muzzle");
    const smile = sample(0.055, 1.543);
    assert.ok(smile[0]<135 && smile[1]<95, "curved mouth remains visible on the muzzle");
    const scarf = sample(0, 1.065);
    assert.ok(scarf[0] > 150 && scarf[0] > 2.4 * scarf[1], "red triangular neckerchief");
  });

  test(`the ${detail} visitor keeps its shared tail pigments, iris and satin nose on the rendered surfaces`, async () => {
    const { scene } = await loadPlayerRig(url);
    const mesh = scene.getObjectByName("ClassicVisitorBody");
    scene.updateMatrixWorld(true);
    const front = (x, y, image) => sampleSurface(mesh, new Vector3(x, y, 5), new Vector3(0, 0, -1), image);
    const chest = front(0.20, 0.84), forehead = front(0, 2.12);
    for (const [t, target] of [[0.43, forehead], [0.58, chest], [0.74, forehead], [0.87, chest], [0.96, forehead]]) {
      const { center, across } = brushFrame(t);
      const ring = sampleSurface(mesh, center.addScaledVector(across, 2.5), across.negate());
      assert.ok(target.every((c, k) => Math.abs(c - ring[k]) <= 15), `tail pigment at ${t}: ${ring} vs ${target}`);
    }
    const pupil = front(0.229, 1.778), iris = front(0.239, 1.718);
    assert.ok(iris[0] > pupil[0] + 40 && iris[0] > iris[2] + 25, "brown iris below the pupil");
    const nose = front(0, 1.667);
    for (const x of [-0.040, 0.040]) assert.ok(front(x, 1.672)[0] < nose[0] - 15, "inset nostril");
    const eyeFinish = front(0.239, 1.718, roughness)[1], noseFinish = front(0, 1.667, roughness)[1];
    assert.ok(eyeFinish + 35 < noseFinish && noseFinish + 65 < front(0.53, 1.635, roughness)[1]);
  });
}
