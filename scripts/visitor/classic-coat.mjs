import { MathUtils } from "three";
import { crown, faceX, sectionAt } from "./classic-head.mjs";

const soft = (a, b, x) => MathUtils.smoothstep(x, a, b);
const mix = MathUtils.lerp;

// Paint in the sculpt's own cylindrical map. White cheeks sweep around the
// side, leaving the ginger nape and the fur between cheek and muzzle intact.
export function buildClassicCoat() {
  const width = 1280,
    height = 1280,
    data = Buffer.alloc(width * height * 3);
  const angles = Array.from({ length: width }, (_, x) => {
    const a = 2 * Math.PI * ((x + 0.5) / width - 0.5);
    return { a: Math.abs(a), s: Math.sin(a), c: Math.cos(a) };
  });
  const ivory = [247, 231, 205],
    ginger = [187, 98, 49];
  let seed = 90857;
  for (let row = 0; row < height; row++) {
    const h = crown * (1 - (row + 0.5) / height),
      [radius] = sectionAt(h);
    for (let col = 0; col < width; col++) {
      const { a, s, c } = angles[col],
        x = Math.abs(faceX(radius, h, s, c));
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 4294967296 - 0.5;
      const grain =
        0.6 * Math.sin(a * 639 + h * 182 + 0.65 * Math.sin(h * 51 + a * 28)) +
        0.4 * Math.sin(a * 1173 + h * 309);
      const fleece = (grain + 0.7 * noise) * 0.0058;
      const muzzleW = 0.311;
      const mz = (x / muzzleW) ** 2.45 + (Math.abs(h - 0.226) / 0.22) ** 2.25;
      const muzzle = (1 - soft(0.94, 1.045, mz + 5 * fleece)) * soft(0.36, 0.78, c);
      const t = MathUtils.clamp((a - 0.4) / 1.55, 0, 1);
      const fan = Math.max(0, Math.sin(Math.PI * t)) ** 0.68;
      const mid = 0.263 + 0.06 * t;
      const top = mid + fan * (0.224 + 0.024 * Math.cos(t * 7));
      const bottom = mid - fan * (0.293 - 0.074 * t);
      const inner = 0.351 + 0.108 * Math.min(1, ((h - 0.335) / 0.26) ** 2);
      const cheek =
        soft(inner - 0.011, inner + 0.011, x) *
        soft(0.4, 0.49, a) *
        (1 - soft(1.82, 1.97, a)) *
        soft(bottom - 0.008, bottom + 0.008, h + fleece) *
        (1 - soft(top - 0.007, top + 0.007, h + fleece));
      const bx = (x - 0.236) / 0.117;
      const bc = 0.692 + 0.013 * bx - 0.031 * bx * bx;
      const brow =
        (1 -
          soft(0.9, 1.12, bx * bx + ((h - bc) / (0.033 + 0.01 * Math.max(0, 1 - bx * bx))) ** 2 + 6 * fleece)) *
        soft(0.55, 0.84, c);
      const cream = Math.max(cheek, muzzle, brow);
      // Two curved lobes meet beneath the nose. Their ends turn up into the cream.
      const mx = Math.min(x, 0.115),
        smileH = 0.266 - 0.026 * Math.sin((Math.PI * mx) / 0.115) + (0.003 * mx) / 0.115;
      const smileDist = Math.min(
        Math.hypot(x - mx, h - smileH),
        Math.hypot(x, h - MathUtils.clamp(h, 0.266, 0.332)),
      );
      const smile = (1 - soft(0.0055, 0.0081, smileDist)) * soft(0.68, 0.9, c);
      const root = (1 - soft(0.12, 0.63, h)) * (0.3 + 0.7 * Math.max(c, 0));
      const nap = 2.5 * grain + 3.2 * noise + 1.3 * Math.sin(9 * a + h * 11) * Math.sin(12 * h - a);
      const i = 3 * (row * width + col);
      for (let k = 0; k < 3; k++) {
        const rust = ginger[k] + [6, 7, 4][k] * h - [18, 17, 10][k] * root;
        const pale = ivory[k] - [6, 9, 11][k] * (1 - soft(0.05, 0.62, h));
        data[i + k] = Math.round(mix(mix(rust, pale, cream) + nap, [72, 43, 32][k], smile));
      }
    }
  }
  return { data, width, height };
}
