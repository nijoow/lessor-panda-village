import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { readGlb, encodeGlb, writeFileAtomic, accessorInfo } from './lib/glb.mjs';

// Copy animation accessor bytes only. No mesh, UV, material, rig or other action
// is re-exported from Blender, so an animation edit cannot change Repa's face.
export function mergeLocomotion(source, authored) {
  const json = structuredClone(source.json);
  const chunks = [Buffer.from(source.bin)];
  let byteLength = source.bin.length;
  const accessors = new Map();
  const copyAccessor = (index) => {
    if (accessors.has(index)) return accessors.get(index);
    const info = accessorInfo(authored, index);
    assert.equal(info.accessor.componentType, 5126);
    assert.equal(info.stride, info.elementBytes * info.elementCount);
    const length = info.accessor.count * info.stride;
    const bytes = Buffer.from(authored.bin.subarray(info.offset, info.offset + length));
    const view = json.bufferViews.length;
    json.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: length });
    chunks.push(bytes); byteLength += bytes.length;
    const result = json.accessors.length;
    json.accessors.push({ ...structuredClone(info.accessor), bufferView: view, byteOffset: 0 });
    accessors.set(index, result);
    return result;
  };
  for (const name of ['RepaWalk', 'RepaRun']) {
    const target = json.animations.findIndex(a => a.name === name);
    const animation = authored.json.animations.find(a => a.name === name);
    assert.ok(target >= 0 && animation, `Missing ${name}`);
    const next = structuredClone(animation);
    for (const sampler of next.samplers) {
      sampler.input = copyAccessor(sampler.input);
      sampler.output = copyAccessor(sampler.output);
    }
    for (const channel of next.channels) {
      const node = authored.json.nodes[channel.target.node];
      const index = json.nodes.findIndex(candidate => candidate.name === node.name);
      assert.ok(index >= 0, `Unknown animated node ${node.name}`);
      // The authoring file must use the identical rest transform/bone hierarchy.
      for (const key of ['translation', 'rotation', 'scale']) {
        const defaults = key === 'scale' ? [1, 1, 1] : key === 'rotation' ? [0, 0, 0, 1] : [0, 0, 0];
        assert.ok((node[key] ?? defaults).every((v, i) => Math.abs(v - (json.nodes[index][key] ?? defaults)[i]) < 1e-5), `${node.name} ${key} changed`);
      }
      channel.target.node = index;
    }
    json.animations[target] = next;
  }
  json.buffers[0].byteLength = byteLength;
  return { json, bin: Buffer.concat(chunks) };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const [sourcePath, authoredPath, outputPath] = process.argv.slice(2);
  assert.ok(sourcePath && authoredPath && outputPath, 'Usage: node scripts/merge-player-locomotion.mjs source.glb tracks.glb output.glb');
  assert.notEqual(resolve(sourcePath), resolve(outputPath), 'Preserve the source GLB');
  const source = readGlb(sourcePath);
  assert.equal(createHash('sha256').update(source.glb).digest('hex'), '60a8e9dc3c26a535d73f5dae7e4f19e87a242a6a990b360582b349e40a88b404');
  const output = encodeGlb(mergeLocomotion(source, readGlb(authoredPath)));
  writeFileAtomic(outputPath, output);
  console.log(`Saved ${outputPath}: ${output.length} bytes, SHA-256 ${createHash('sha256').update(output).digest('hex')}`);
}
