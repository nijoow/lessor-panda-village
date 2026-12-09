// Continuous markings and material-specific shading share the visitor's single skinned draw call.
import { createRequire } from "node:module";
import { MathUtils } from "three";
const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));

const cocoa = [115, 72, 53];
const width = 2048, height = 1792, tile = 240, x0 = height + 8;
export const faceAtlasWidth = height / width;
const tileY = { arm: 260, coat: 512, cloth: 764 };
const clamp = MathUtils.clamp, mix = MathUtils.lerp;
const soft = (a, b, v) => MathUtils.smoothstep(v, a, b);
function tileUV(name, u, v) {
  return [(x0 + 1 + clamp(u, 0, 1) * (tile - 2)) / width,
    (tileY[name] + 1 + clamp(v, 0, 1) * (tile - 2)) / height];
}
export const armUV = (u, t) => tileUV("arm", u, t);
export const bodyUV = (pigment, pads, length) => tileUV("coat", pigment, 0.12 * (1 - pads) + 0.86 * length);
export const kerchiefUV = (height, fold) => tileUV("cloth", height, (fold + 1) * 0.5);

function paintTile(paint) {
  const pixels = Buffer.alloc(tile * tile * 3);
  for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
    const u = clamp((x - 1) / (tile - 2), 0, 1), v = clamp((y - 1) / (tile - 2), 0, 1);
    const rgb = paint(u, v);
    for (let k = 0; k < 3; k++) pixels[3 * (y * tile + x) + k] = clamp(Math.round(rgb[k]), 0, 255);
  }
  return pixels;
}

function bodyColor(u, v, ginger) {
  const t = clamp((v - 0.12) / 0.86, 0, 1);
  const phase = Math.PI * 2 * (3.4 * t + 0.02) + 0.20 * Math.sin(15 * u + 3.4 * t);
  const nap = Math.sin(83 * u + 25 * t + Math.sin(29 * t)) * Math.sin(61 * u - 14 * t);
  const darkRing = soft(-0.43, 0.48, Math.cos(phase) + 0.048 * nap) * (1 - soft(0.87, 0.98, t));
  const brush = soft(0.10, 0.30, t);
  return cocoa.map((c, k) => {
    const body = c + [116, 76, 54][k] * (u - 0.369);
    const stripe = mix(ginger[k], c, darkRing);
    return mix(mix(body, stripe, brush) + 1.9 * nap * brush, [166, 108, 94][k], 1 - soft(0.015, 0.115, v));
  });
}

function clothColor(u, v) {
  const hem = Math.exp(-(((u - 0.053) / 0.023) ** 2));
  const weave = 1.3 * Math.sin(2 * Math.PI * (46 * u + 29 * v)) * Math.sin(2 * Math.PI * (43 * u - 23 * v));
  return [155 + 21 * v + 19 * hem + weave, 43 + 10 * v + 12 * hem + weave, 42 + 8 * v + 9 * hem + weave];
}

function forepawPatch() {
  const pixels = Buffer.alloc(tile * tile * 3);
  const soft = (a, b, v) => MathUtils.smoothstep(v, a, b);
  for (let y = 0; y < tile; y++) {
    const t = (y - 1) / (tile - 2);
    for (let x = 0; x < tile; x++) {
      const u = (x - 1) / (tile - 2),
        around = Math.PI * 2 * (u - 0.5);
      const mitten = soft(0.53, 0.87, t);
      const nap = Math.cos(around) * 2.2 + Math.sin(around * 15 + t * 42) * Math.sin(around * 21 - t * 57) * 1.25;
      // Palm faces inwards. These marks only turn towards the camera when the paw turns.
      const bean = (u0, t0, rx, ry) => 1 - soft(0.76, 1.04, Math.hypot((u - u0) / rx, (t - t0) / ry));
      const pads = Math.max(
        bean(0.5, 0.783, 0.084, 0.047),
        bean(0.422, 0.861, 0.029, 0.028),
        bean(0.5, 0.877, 0.031, 0.031),
        bean(0.578, 0.861, 0.029, 0.028),
      );
      const fur = cocoa.map((c, k) => c + [8, 6, 4][k] - [15, 11, 8][k] * mitten + nap);
      pixels.set(
        fur.map((v, k) => Math.round(MathUtils.lerp(v, [161, 103, 88][k], pads * 0.47))),
        (y * tile + x) * 3,
      );
    }
  }
  return pixels;
}

function raw(input, width, height, left, top) {
  return { input, raw: { width, height, channels: 3 }, left, top };
}

export async function packClassicAtlas({ data, finish, width: srcW, height: srcH, ginger }) {
  const sourceRGB = { raw: { width: srcW, height: srcH, channels: 3 } };
  const face = await sharp(data, sourceRGB).resize(height, height).raw().toBuffer();
  const tiles = { coat: paintTile((u, v) => bodyColor(u, v, ginger)), arm: forepawPatch(), cloth: paintTile(clothColor) };
  const color = sharp({ create: { width, height, channels: 3, background: "#815033" } })
    .composite([raw(face, height, height, 0, 0),
      ...Object.entries(tiles).map(([key, input]) => raw(input, tile, tile, x0, tileY[key]))])
    .jpeg({ quality: 94, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();

  const n = height / 2, mapWidth = width / 2;
  const fine = await sharp(data, sourceRGB).resize(n, n).greyscale().raw().toBuffer();
  const grayscale = { raw: { width: n, height: n, channels: 1 } };
  const softFur = await sharp(fine, grayscale).blur(1.45).greyscale().raw().toBuffer();
  const finishMap = await sharp(finish, { raw: { width: srcW, height: srcH, channels: 1 } })
    .resize(n, n, { kernel: "linear" }).greyscale().raw().toBuffer();
  const surface = Buffer.from(finishMap);
  // Extend each polished island by two texels so bilinear filtering cannot
  // pull matte padding into an eye or the tip of the nose.
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const value = finishMap[y * n + x];
    if (value >= 225) continue;
    for (let j = Math.max(0, y - 2); j <= Math.min(n - 1, y + 2); j++) {
      for (let k = Math.max(0, x - 2); k <= Math.min(n - 1, x + 2); k++) {
        const i = j * n + k;
        surface[i] = Math.min(surface[i], value);
      }
    }
  }
  const normals = Buffer.alloc(3 * n * n), pbr = Buffer.alloc(3 * mapWidth * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < mapWidth; x++) {
    let roughness = 225;
    if (x < n) {
      const i = y * n + x;
      roughness = surface[i];
      const l = y * n + Math.max(0, x - 1), r = y * n + Math.min(n - 1, x + 1);
      const u = Math.max(0, y - 1) * n + x, d = Math.min(n - 1, y + 1) * n + x;
      // Only the local nap gets relief. Suppress marking edges, UV seams and polished features.
      const edge = Math.max(Math.abs(fine[r] - fine[l]), Math.abs(fine[d] - fine[u]));
      const strength = (1 - soft(9, 30, edge)) * soft(165, 215, roughness) / 42;
      const dx = (fine[r] - softFur[r] - fine[l] + softFur[l]) * strength;
      const dy = (fine[d] - softFur[d] - fine[u] + softFur[u]) * strength;
      const length = Math.hypot(dx, dy, 1);
      normals.set([Math.round(127.5 * (1 - dx / length)), Math.round(127.5 * (1 - dy / length)),
        Math.round(127.5 * (1 + 1 / length))], 3 * i);
    } else if (x * 2 >= x0 - 4) {
      if (y * 2 >= tileY.cloth - 6 && y * 2 < tileY.cloth + tile + 6) roughness = 195;
      else if (y * 2 >= tileY.arm - 6 && y * 2 < tileY.arm + tile + 6) roughness = 222;
    }
    pbr.set([255, roughness, 0], 3 * (y * mapWidth + x));
  }
  const normal = sharp({ create: { width: mapWidth, height: n, channels: 3, background: "#8080ff" } })
    .composite([raw(normals, n, n, 0, 0)]).jpeg({ quality: 88, chromaSubsampling: "4:4:4" }).toBuffer();
  const roughness = sharp(pbr, { raw: { width: mapWidth, height: n, channels: 3 } }).png().toBuffer();
  return Promise.all([color, normal, roughness]);
}
