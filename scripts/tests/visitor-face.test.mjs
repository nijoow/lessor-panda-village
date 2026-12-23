import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { AnimationMixer, Raycaster, Vector3 } from "three";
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

  test(`the ${detail} visitor has a round cream bib and separate chocolate paws`, async () => {
    const { scene } = await loadPlayerRig(url);
    const mesh = scene.getObjectByName("ClassicVisitorBody");
    scene.updateMatrixWorld(true);
    const front = (x, y) => sampleSurface(mesh, new Vector3(x, y, 3), new Vector3(0, 0, -1));
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      const at = r => front(r * Math.cos(angle), .624 + r * Math.sin(angle));
      const [red, green, blue] = at(.18);
      assert.ok(red > 225 && green > 195 && blue > 155, detail + " gaps inside the bib");
      assert.ok(at(.28)[1] < 120, detail + " cream leaked past its outline");
    }
    for (const x of [-.275, .275]) {
      assert.ok(front(x, .14)[0] + 15 < front(x, .55)[0], "rounded foot reads against the belly");
    }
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

test("the presenting paw exposes three finger pads and a palm in the near and medium wave", async () => {
  const { scene, animations } = await loadPlayerRig(urls.near);
  const mesh = scene.getObjectByName("ClassicVisitorBody");
  const mixer = new AnimationMixer(scene);
  const wave = animations.find(clip => clip.name === "RepaWave");
  mixer.clipAction(wave).play();
  mixer.setTime(wave.duration * .38);
  scene.updateMatrixWorld(true);
  // Probe between the new pads as well as their centres. At the wave crest
  // the thumb-side edge must not merge into a single peach blob.
  for (const level of ["near", "medium"]) {
    if (level === "medium") mesh.geometry = (await loadPlayerRig(urls.medium)).scene.getObjectByName(mesh.name).geometry;
    const sample = (x, y) => sampleSurface(mesh, new Vector3(x, y, 5), new Vector3(0, 0, -1));
    const cocoa = sample(.798, 1.312);
    assert.ok(cocoa[0] < 125, level + " palm has a dark gap between the pads");
    for (const [x, y] of [[.744, 1.364], [.822, 1.352], [.873, 1.292], [.767, 1.246]]) {
      const pad = sample(x, y);
      assert.ok(pad[0] > 220 && pad[0] > cocoa[0] + 100 && pad[1] > cocoa[1] + 70, level + " paw pad at " + x);
    }
  }
});

test("the palm pads turn inward during the stride and only the waving paw turns out", async () => {
  const { scene, animations } = await loadPlayerRig(urls.near);
  const body = scene.getObjectByName("ClassicVisitorBody");
  const { uv, position } = body.geometry.attributes;
  // The large palm cushion comes first on each hand. Its two polar
  // vertices bracket four rings of twelve points on the hand bone.
  const pads = [-1, 1].map(side => {
    const ids = [];
    for (let i = 0; i < uv.count; i++) {
      if (uv.getX(i) > .875 && uv.getY(i) > .285 && uv.getY(i) < .29 && position.getX(i) * side > .55)
        ids.push(i);
    }
    assert.equal(ids.length, 4 * 50);
    return () => body.getVertexPosition(ids[49], new Vector3())
      .sub(body.getVertexPosition(ids[0], new Vector3())).normalize();
  });
  const mixer = new AnimationMixer(scene);
  for (const clip of animations.filter(a => /^(RepaIdle|RepaWalk|RepaRun|RepaWave)$/.test(a.name))) {
    mixer.stopAllAction();
    mixer.clipAction(clip).reset().play();
    const frames = Math.round(clip.duration * 200);
    let previous;
    for (let i = 0; i <= frames; i++) {
      const phase = i / frames;
      mixer.setTime(clip.duration * phase);
      scene.updateMatrixWorld(true);
      const [left, right] = pads.map(read => read());
      assert.ok(left.x > .7, clip.name + " free paw");
      if (clip.name !== "RepaWave" || phase < .015 || phase > .985) assert.ok(right.x < -.7, clip.name);
      if (clip.name === "RepaWave" && phase >= .25 && phase <= .75) assert.ok(right.z > .85);
      if (previous) assert.ok(previous.angleTo(right) < .12, clip.name + " palm must turn continuously");
      previous = right;
    }
  }
});
