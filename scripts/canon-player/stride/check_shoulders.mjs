// Compare the shipped v9.1 files with the v9 gait the player reviewed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { encodeGlb, readGlb } from "../../lib/glb.mjs";

const [original, edited, output] = process.argv.slice(2);

async function readModel(filename) {
  const model = readGlb(filename);
  delete model.json.materials;
  delete model.json.textures;
  delete model.json.images;
  for (const mesh of model.json.meshes)
    for (const primitive of mesh.primitives) delete primitive.material;
  const raw = encodeGlb(model);
  return new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), "");
}

function checkClips(before, after) {
  assert.deepEqual(after.animations.map(c => c.name).sort(), before.animations.map(c => c.name).sort());
  const report = {};
  for (const previous of before.animations) {
    const current = after.animations.find(c => c.name === previous.name);
    const tracks = new Map(current.tracks.map(t => [t.name, t]));
    assert.equal(previous.tracks.length, tracks.size);
    assert.equal(current.duration, previous.duration);
    for (const oldTrack of previous.tracks) {
      const track = tracks.get(oldTrack.name);
      assert.equal(track.getInterpolation(), oldTrack.getInterpolation(), oldTrack.name);
      assert.deepEqual(track.times, oldTrack.times, oldTrack.name);
      assert.deepEqual(track.values, oldTrack.values, oldTrack.name);
    }
    report[current.name] = tracks.size;
  }
  return report;
}

function checkSurface(before, after) {
  const results = {};
  before.scene.traverse(obj => {
    if (!obj.isSkinnedMesh) return;
    const previous = obj.geometry.attributes;
    const nextObj = after.scene.getObjectByName(obj.name);
    const current = nextObj.geometry.attributes;
    for (const prop of ["uv", "skinIndex", "skinWeight"])
      assert.deepEqual(previous[prop].array, current[prop].array, obj.name + " " + prop);
    const bind = obj.skeleton.boneInverses.map(m => m.elements);
    assert.deepEqual(bind, nextObj.skeleton.boneInverses.map(m => m.elements));
    const a = previous.position, b = current.position;
    assert.equal(a.count, b.count);
    let moved = 0;
    for (let i = 0; i < a.count; ++i) {
      if (a.getX(i) === b.getX(i) && a.getY(i) === b.getY(i) && a.getZ(i) === b.getZ(i)) continue;
      assert.ok(a.getY(i) > .77 && Math.abs(a.getX(i)) > .16 && a.getY(i) < 1.45, "Outside shoulder area");
      ++moved;
    }
    if (obj.morphTargetDictionary) assert.equal(moved, 0, "Face geometry moved");
    else assert.ok(moved > 300, "Shoulder surface was not edited");
    results[obj.name] = { vertices: a.count, moved };
  });
  return results;
}

const report = {};
const strideCheck = fileURLToPath(new URL("./check_stride.mjs", import.meta.url));
for (const [tier, subdir] of [["hero", ""], ["distance", "distance"]]) {
  const baselineReport = join(edited, tier + "-v9-stride.json");
  execFileSync(process.execPath, [strideCheck, join(original, subdir), baselineReport]);
  const load = p => JSON.parse(readFileSync(p, "utf8"));
  assert.deepEqual(load(baselineReport), load(join(edited, tier + "-stride.json")), tier + " foot contact or gait changed");
}
for (const who of ["Repa", "Remi"]) {
  const model = {};
  for (const tier of ["", "distance"]) {
    const [a, b] = await Promise.all([original, edited].map(folder => readModel(join(folder, tier, who + ".glb"))));
    model[tier || "hero"] = { identicalTracks: checkClips(a, b) };
    if (!tier) model.hero.geometry = checkSurface(a, b);
  }
  report[who] = model;
}
writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
