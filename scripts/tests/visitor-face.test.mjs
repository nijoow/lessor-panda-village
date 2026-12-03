import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { Raycaster, Vector3 } from "three";
import urls from "../../src/constants/visitorLods.json" with { type: "json" };
import assets from "../../src/constants/assets.json" with { type: "json" };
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
    assert.equal(json.asset.extras.visitorSource, assets.player.sources.base);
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
      const eye = sample(s * 0.248, 1.92);
      assert.ok(Math.max(...eye) < 110, "espresso bead eye");
      const rear = sample(s * 0.248, 1.92, -1);
      assert.ok(rear[0] > 175 && rear[0] > rear[1] + 58, "ginger rear fur occludes the eye");
      assert.ok(ivory(sample(s * 0.527, 1.77)), "white cheek mask");
      assert.ok(ivory(sample(s * 0.21, 2.15)), "white brow");
      assert.ok(ivory(sample(s * 0.661, 2.61)), "white ear piping");
      assert.ok(sample(s * 0.601, 2.46)[0] < 165, "dark ear cup");
      if (detail !== "far") assert.ok(ivory(sample(s * 0.248 - 0.016, 1.95)), "small offset eye catchlight");
    }
    assert.ok(Math.max(...sample(0, 1.75)) < 95, "a dark nose on the white muzzle");
    const scarf = sample(0, 1.14);
    assert.ok(scarf[0] > 150 && scarf[0] > 2.4 * scarf[1], "red triangular neckerchief");
  });
}
