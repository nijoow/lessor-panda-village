import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { readGlb, accessorInfo, readComponent } from '../lib/glb.mjs';
import { loadSource } from './helpers/load-source.mjs';

const {
  STRIDE_REPA_MODEL,
  STRIDE_REMI_MODEL,
  SHOULDER_REPA_MODEL,
  SHOULDER_REMI_MODEL,
  STRIDE_V92_REPA_MODEL,
  STRIDE_V92_REMI_MODEL,
} = loadSource('src/lib/player/canonModelProfiles.ts');

test('stride v9.2 profiles leave v9 and v9.1 untouched while exposing new isolated URLs', () => {
  assert.ok(STRIDE_REPA_MODEL.urls[0].startsWith('/models/player/canon-stride-v9/Repa.glb'));
  assert.ok(STRIDE_REMI_MODEL.urls[0].startsWith('/models/player/canon-stride-v9/Remi.glb'));
  assert.ok(SHOULDER_REPA_MODEL.urls[0].startsWith('/models/player/canon-stride-v9.1/Repa.glb'));
  assert.ok(SHOULDER_REMI_MODEL.urls[0].startsWith('/models/player/canon-stride-v9.1/Remi.glb'));
  assert.ok(STRIDE_V92_REPA_MODEL.urls[0].startsWith('/models/player/canon-stride-v9.2/Repa.glb'));
  assert.ok(STRIDE_V92_REMI_MODEL.urls[0].startsWith('/models/player/canon-stride-v9.2/Remi.glb'));
  assert.deepEqual(STRIDE_V92_REPA_MODEL.stepLengths, STRIDE_REPA_MODEL.stepLengths);
  assert.deepEqual(STRIDE_V92_REMI_MODEL.stepLengths, STRIDE_REMI_MODEL.stepLengths);
});

test('shipped canon-stride-v9.2 hero and distance GLBs exist and keep Wave eyes open across greeting peak', () => {
  for (const who of ['Repa', 'Remi']) {
    const hero = new URL(`../../public/models/player/canon-stride-v9.2/${who}.glb`, import.meta.url);
    const dist = new URL(`../../public/models/player/canon-stride-v9.2/distance/${who}.glb`, import.meta.url);
    assert.ok(existsSync(hero), `${who} v9.2 hero GLB missing`);
    assert.ok(existsSync(dist), `${who} v9.2 distance GLB missing`);

    const doc = readGlb(hero);
    const json = doc.json;
    assert.equal(json.animations.length, 9);
    const faceNode = json.nodes.findIndex((n) => n.mesh !== undefined && json.meshes[n.mesh].extras?.targetNames);
    assert.ok(faceNode >= 0);
    const morphs = json.meshes[json.nodes[faceNode].mesh].extras.targetNames;
    const bl = morphs.indexOf('Blink.L');
    const br = morphs.indexOf('Blink.R');
    const wave = json.animations.find((a) => a.name === `${who}Wave`);
    const ch = wave.channels.find((c) => c.target.path === 'weights' && c.target.node === faceNode);
    const sampler = wave.samplers[ch.sampler];
    const inp = accessorInfo(doc, sampler.input);
    const out = accessorInfo(doc, sampler.output);
    const duration = readComponent(inp, inp.accessor.count - 1, 0);
    let settleBlinkPeak = 0;
    for (let i = 0; i < inp.accessor.count; i++) {
      const t = readComponent(inp, i, 0);
      const phase = t / duration;
      const blinkL = readComponent(out, i * morphs.length + bl, 0);
      const blinkR = readComponent(out, i * morphs.length + br, 0);
      if (phase >= 0.2 && phase <= 0.72) {
        assert.ok(blinkL < 0.01 && blinkR < 0.01, `${who}Wave blinked during greeting peak at phase ${phase}`);
      }
      if (phase > 0.74 && phase < 0.92) {
        settleBlinkPeak = Math.max(settleBlinkPeak, blinkL, blinkR);
      }
    }
    assert.ok(settleBlinkPeak > 0.9, `${who}Wave missing natural settle-down blink`);
  }
});
