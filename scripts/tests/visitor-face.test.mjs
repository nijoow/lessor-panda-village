import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { Raycaster, Vector3 } from "three";
import urls from "../../src/constants/visitorLods.json" with { type: "json" };
import { readGlb } from "../lib/glb.mjs";
import { loadPlayerRig } from "./helpers/player-contacts.mjs";

const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));
const near = readGlb(new URL("../../public" + urls.near.split("?")[0], import.meta.url));
const { json, bin } = near;
const primitive = json.meshes[0].primitives[0];
const material = json.materials[primitive.material];
const texture = json.textures[material.pbrMetallicRoughness.baseColorTexture.index];
const view = json.bufferViews[json.images[texture.source].bufferView];
const atlas = await sharp(bin.subarray(view.byteOffset, view.byteOffset + view.byteLength))
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

for (const [detail, url] of Object.entries(urls)) {
  test(`the ${detail} visitor shows the classic red kerchief, white mask and circular eyes only on its face`, async () => {
    assert.equal(json.asset.extras.visitorSource, "classic-plush");
    assert.equal(json.meshes.length, 1);
    assert.equal(json.materials.length, 1);
    const { scene } = await loadPlayerRig(url);
    const mesh = scene.getObjectByName("ClassicVisitorBody");
    scene.updateMatrixWorld(true);
    function sample(x, y, side = 1) {
      const cast = new Raycaster(new Vector3(x, y, 10 * side), new Vector3(0, 0, -side));
      const hit = cast.intersectObject(mesh)[0];
      assert.ok(hit, `visible surface at ${x}, ${y}`);
      const { width, height, channels } = atlas.info;
      const i = (Math.floor(hit.uv.y * height) * width + Math.floor(hit.uv.x * width)) * channels;
      return atlas.data.subarray(i, i + 3);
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
}
