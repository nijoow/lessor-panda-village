// Continuous markings and material-specific shading share the visitor's single skinned draw call.
import { createRequire } from "node:module";
import { MathUtils } from "three";
const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));

export const pigments = {
  ginger: [193, 99, 49],
  cocoa: [115, 72, 53],
  russet: [111, 51, 37],
  ivory: [247, 235, 215],
};
const width = 2048, height = 1792, tile = 240, x0 = height + 8;
export const faceAtlasWidth = height / width;
const tileY = { eye: 8, arm: 260, coat: 512, cloth: 764, nose: 1016, ear: 1268 };
const clamp = MathUtils.clamp, mix = MathUtils.lerp;
const soft = (a, b, v) => MathUtils.smoothstep(v, a, b);
function tileUV(name, u, v) {
  return [(x0 + 1 + clamp(u, 0, 1) * (tile - 2)) / width,
    (tileY[name] + 1 + clamp(v, 0, 1) * (tile - 2)) / height];
}
export const eyeUV = (x, y) => tileUV("eye", 0.5 + 0.47 * x, 0.5 - 0.47 * y);
export const noseUV = (x, y) => tileUV("nose", 0.5 + 0.47 * x, 0.5 - 0.47 * y);
export const earUV = (height, rim) => tileUV("ear", height, rim);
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

function bodyColor(u, v) {
  const t = clamp((v - 0.12) / 0.86, 0, 1);
  const phase = Math.PI * 2 * (3.4 * t + 0.02) + 0.20 * Math.sin(15 * u + 3.4 * t);
  const nap = Math.sin(83 * u + 25 * t + Math.sin(29 * t)) * Math.sin(61 * u - 14 * t);
  const darkRing = soft(-0.43, 0.48, Math.cos(phase) + 0.048 * nap) * (1 - soft(0.87, 0.98, t));
  const brush = soft(0.10, 0.30, t);
  return pigments.cocoa.map((c, k) => {
    const body = c + [116, 76, 54][k] * (u - 0.369);
    const stripe = mix(pigments.ginger[k], c, darkRing);
    return mix(mix(body, stripe, brush) + 1.9 * nap * brush, [166, 108, 94][k], 1 - soft(0.015, 0.115, v));
  });
}

function clothColor(u, v) {
  const hem = Math.exp(-(((u - 0.053) / 0.023) ** 2));
  const weave = 1.3 * Math.sin(2 * Math.PI * (46 * u + 29 * v)) * Math.sin(2 * Math.PI * (43 * u - 23 * v));
  return [155 + 21 * v + 19 * hem + weave, 43 + 10 * v + 12 * hem + weave, 42 + 8 * v + 9 * hem + weave];
}

function eyeColor(u, v) {
  const x = (u - 0.5) / 0.47, y = (0.5 - v) / 0.47;
  const r = Math.hypot(x, y), angle = Math.atan2(y, x);
  // A separate small convex corneal highlight uses the ivory swatch outside the iris disk.
  if (r > 1.23) return [255, 248, 231];
  const pupil = 1 - soft(0.56, 0.67, Math.hypot(x, y - 0.035));
  const iris = (1 - soft(0.78, 0.99, r)) * (1 - pupil);
  const lower = soft(-0.30, 0.90, -y);
  const rays = 3.0 * Math.sin(31 * angle + 0.74 * Math.sin(17 * angle) + 4 * r);
  const bounce = Math.exp(-(((x - 0.32) / 0.25) ** 2) - ((y + 0.54) / 0.13) ** 2);
  return [38, 27, 26].map((c, k) => mix(mix(c, [30, 21, 23][k], pupil),
    [72, 45, 34][k] + [49, 39, 21][k] * lower + rays, iris) + [18, 13, 7][k] * bounce);
}

function noseColor(u, v) {
  const x = (u - 0.5) / 0.47, y = (0.5 - v) / 0.47;
  const nostril = Math.exp(-(((Math.abs(x) - 0.56) / 0.15) ** 2) - ((y - 0.095 - 0.22 * (Math.abs(x) - 0.56)) / 0.135) ** 2);
  const ridge = Math.exp(-((x / 0.75) ** 2) - ((y - 0.44) / 0.38) ** 2);
  const grain = 1.8 * Math.sin(105 * u + 2 * Math.sin(60 * v)) * Math.cos(107 * v + 0.6 * Math.sin(66 * u));
  return [74, 46, 37].map((c, k) => c + ridge * [20, 13, 9][k] - nostril * [42, 29, 24][k] + grain);
}

function earColor(h, rim) {
  const grain = Math.sin(107 * h + 21 * rim + 1.6 * Math.sin(32 * rim)) * Math.sin(68 * h - 17 * rim);
  const fine = Math.sin(237 * h + 55 * rim);
  const edge = 0.30 + 0.016 * grain + 0.009 * fine;
  const ivory = soft(edge - 0.032, edge + 0.040, rim) * (1 - 0.57 * soft(0.76, 1, rim));
  const root = (1 - soft(0.13, 0.58, h)) * (0.35 + 0.65 * soft(0.62, 0.90, rim));
  return [91, 48, 39].map((c, k) => {
    const inside = c + [56, 37, 27][k] * soft(0.04, 0.3, rim) + [13, 8, 5][k] * (1 - h);
    return mix(mix(inside, pigments.ivory[k], ivory), pigments.ginger[k], root) + 3 * grain + 1.6 * fine;
  });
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
      const fur = pigments.cocoa.map((c, k) => c + [8, 6, 4][k] - [15, 11, 8][k] * mitten + nap);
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

export async function packClassicAtlas({ data, relief, width: srcW, height: srcH }) {
  const face = await sharp(data, { raw: { width: srcW, height: srcH, channels: 3 } })
    .resize(height, height).raw().toBuffer();
  const tiles = { eye: paintTile(eyeColor), nose: paintTile(noseColor), ear: paintTile(earColor),
    coat: paintTile(bodyColor), arm: forepawPatch(), cloth: paintTile(clothColor) };
  const color = sharp({ create: { width, height, channels: 3, background: "#815033" } })
    .composite([raw(face, height, height, 0, 0),
      ...Object.entries(tiles).map(([key, input]) => raw(input, tile, tile, x0, tileY[key]))])
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();

  const n = height / 2;
  const heights = await sharp(relief, { raw: { width: srcW, height: srcH, channels: 1 } })
    .resize(n, n).greyscale().raw().toBuffer();
  const normals = Buffer.alloc(3 * n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (heights[y * n + (x + 1) % n] - heights[y * n + (x + n - 1) % n]) / 112;
    const dy = (heights[Math.min(n - 1, y + 1) * n + x] - heights[Math.max(0, y - 1) * n + x]) / 112;
    const size = Math.hypot(dx, dy, 1);
    normals.set([Math.round(127.5 * (1 - dx / size)), Math.round(127.5 * (1 - dy / size)),
      Math.round(127.5 * (1 + 1 / size))], 3 * (y * n + x));
  }
  const normal = sharp({ create: { width: width / 2, height: n, channels: 3, background: "#8080ff" } })
    .composite([raw(normals, n, n, 0, 0)]).jpeg({ quality: 87, chromaSubsampling: "4:4:4" }).toBuffer();

  // Green encodes linear roughness. Stretch each swatch across its gutters for mip filtering.
  const pw = width / 8, ph = height / 8, pbr = Buffer.alloc(3 * pw * ph);
  for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
    let roughness = 227;
    if (8 * x >= x0 - 4) {
      const key = Math.floor((8 * y - 2) / 252);
      roughness = [53, 222, 225, 195, 110, 231][key] ?? 227;
    }
    pbr.set([255, roughness, 0], 3 * (y * pw + x));
  }
  const roughness = sharp(pbr, { raw: { width: pw, height: ph, channels: 3 } }).png().toBuffer();
  return Promise.all([color, normal, roughness]);
}
