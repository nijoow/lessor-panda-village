import { MathUtils } from "three";
import { pigments } from "./classic-atlas.mjs";
import { crown, faceX, sectionAt } from "./classic-head.mjs";

const soft = (a, b, x) => MathUtils.smoothstep(x, a, b);
const mix = MathUtils.lerp;

// Paint overlapping, tapered fibers in crown-to-cheek whorls. Both maps use
// the same stroke field, so a light moving across the face picks up the nap.
function groom(width, height) {
  const pile = new Float32Array(width * height);
  let seed = 90857;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 126000; i++) {
    const x = random() * width, y = random() * height;
    const signed = Math.sin(2 * Math.PI * (x / width - 0.5));
    const h = 1 - y / height;
    const cheek = Math.exp(-(((h - 0.38) / 0.23) ** 2));
    const spread = Math.min(1, 3.7 * Math.abs(signed));
    const angle = Math.sign(signed) * spread * (0.41 + 0.93 * cheek) +
      0.13 * Math.sin(20 * h + 5 * signed) + (random() - 0.5) * 0.65;
    const dx = Math.sin(angle) * 0.49, dy = Math.cos(angle);
    const length = 3 + 12 * random() ** 2 + 5 * cheek, bend = (random() - 0.5) * 2.2;
    const contrast = (random() < 0.46 ? -1 : 1) * (0.45 + 0.55 * random());
    for (let j = 0; j <= length; j++) {
      const t = j / length, taper = Math.sin(Math.PI * t);
      const px = x + dx * j + bend * t * (1 - t), py = y + dy * j;
      const ix = Math.floor(px), iy = Math.floor(py);
      if (iy < 0 || iy + 1 >= height) continue;
      const ax = px - ix, ay = py - iy, k = iy * width;
      const l = (ix + width) % width, r = (l + 1) % width, value = contrast * taper;
      pile[k + l] += value * (1 - ax) * (1 - ay);
      pile[k + r] += value * ax * (1 - ay);
      pile[k + width + l] += value * (1 - ax) * ay;
      pile[k + width + r] += value * ax * ay;
    }
  }
  return pile;
}

export function buildClassicCoat() {
  const width = 1280, height = 1280;
  const data = Buffer.alloc(width * height * 3);
  const relief = Buffer.alloc(width * height);
  const pile = groom(width, height);
  const angles = Array.from({ length: width }, (_, col) => {
    const a = 2 * Math.PI * ((col + 0.5) / width - 0.5);
    return [Math.abs(a), Math.sin(a), Math.cos(a)];
  });
  const { ginger, ivory, russet } = pigments;
  for (let row = 0; row < height; row++) {
    const h = crown * (1 - (row + 0.5) / height), [radius] = sectionAt(h);
    for (let col = 0; col < width; col++) {
      const [a, s, c] = angles[col], x = Math.abs(faceX(radius, h, s, c));
      const front = soft(0.45, 0.83, c), i = row * width + col;
      const fiber = Math.tanh(pile[i]);
      const sweep = Math.sin(69 * a - 22 * h + 1.6 * Math.sin(18 * h + 9 * a));
      const feather = 0.0043 * sweep + 0.0035 * Math.sin(151 * a - 55 * h) + 0.0075 * fiber;

      // A dark ginger band follows the old visitor's eye-to-jaw markings.
      const line = 0.280 + 0.118 * Math.exp(-(((h - 0.230) / 0.159) ** 2));
      const band = Math.exp(-(((x - line + 0.7 * feather) / (0.061 + 0.018 * (1 - h))) ** 4)) *
        soft(0.034, 0.14, h) * (1 - soft(0.429, 0.554, h)) * front;
      const orbit = ((x - 0.229) / 0.100) ** 2 + ((h - 0.480) / 0.105) ** 2;
      const lash = Math.exp(-orbit * 0.88) * front;

      const mz = (x / 0.315) ** 2.4 + (Math.abs(h - 0.225) / 0.218) ** 2.16;
      const muzzle = (1 - soft(0.91, 1.09, mz + 3.8 * feather)) * soft(0.4, 0.78, c);
      const t = MathUtils.clamp((a - 0.399) / 1.54, 0, 1);
      const fan = Math.max(0, Math.sin(Math.PI * t)) ** 0.67;
      const mid = 0.271 + 0.066 * t;
      const top = mid + fan * (0.223 + 0.019 * Math.cos(7 * t));
      const bottom = mid - fan * (0.274 - 0.067 * t);
      const inner = 0.396 + 0.084 * Math.min(1, ((h - 0.33) / 0.25) ** 2);
      // The guard hairs fan out around the cheek; avoid a smooth painted oval.
      const tips = 0.072 * Math.sin(55 * h + 2.4 * a) + 0.047 * Math.sin(91 * h + 3.1 * a);
      const cheek = soft(inner - 0.021, inner + 0.021, x + 0.74 * feather) *
        soft(0.41, 0.49, a) * (1 - soft(1.72, 1.94, a - tips)) *
        soft(bottom - 0.013, bottom + 0.013, h + feather) *
        (1 - soft(top - 0.012, top + 0.012, h + feather));
      const bx = (x - 0.236) / 0.098;
      const bc = 0.688 + 0.029 * bx - 0.009 * bx * bx;
      const brow = (1 - soft(0.79, 1.15, bx * bx + ((h - bc) / 0.055) ** 2 + 2.4 * feather)) *
        soft(0.55, 0.84, c);
      const cream = Math.max(cheek, muzzle, brow);
      const mx = Math.min(x, 0.108);
      const smileH = 0.266 - 0.026 * Math.sin(Math.PI * mx / 0.108) + 0.003 * mx / 0.108;
      const smileDist = Math.min(Math.hypot(x - mx, h - smileH),
        Math.hypot(x, h - MathUtils.clamp(h, 0.266, 0.337)));
      const smile = (1 - soft(0.0036, 0.0087, smileDist)) * front;
      const lowerLip = Math.exp(-((x / 0.052) ** 4) - ((h - (0.236 + 0.006 * (x / 0.052) ** 2)) / 0.006) ** 2) * front;
      let follicles = 0;
      if (x > 0.085 && x < 0.234 && h > 0.23 && h < 0.32 && front) {
        for (const [px, py] of [[0.135, 0.301], [0.190, 0.282], [0.154, 0.258]]) {
          follicles += Math.exp(-(((x - px) / 0.0065) ** 2) - ((h - py) / 0.006) ** 2);
        }
      }
      const root = (1 - soft(0.10, 0.64, h)) * (0.30 + 0.70 * Math.max(c, 0));
      const nap = 9.0 * fiber + 0.72 * sweep + 2.7 * Math.sin(9 * a + h * 11) * Math.sin(12 * h - 2 * a);
      const jaw = (1 - soft(0.04, 0.31, h)) * (0.6 + 0.4 * front);
      const bridge = Math.exp(-((x / 0.11) ** 2) - ((h - 0.47) / 0.115) ** 2) * front;
      for (let k = 0; k < 3; k++) {
        const crown = ginger[k] + h * [5, 6, 4][k] - root * [19, 17, 11][k] + bridge * [9, 5, 1][k];
        const colored = mix(crown, russet[k], Math.max(0.94 * band, 0.78 * lash));
        const pale = ivory[k] - jaw * [9, 12, 15][k] - 48 * follicles - [23, 35, 32][k] * lowerLip;
        data[i * 3 + k] = MathUtils.clamp(Math.round(mix(mix(colored, pale, cream) + nap * (1 - 0.34 * cream),
          [68, 41, 33][k], smile)), 0, 255);
      }
      relief[i] = Math.round(127 + 41 * fiber + 1.6 * sweep + 4 * cream - 15 * smile - 8 * follicles);
    }
  }
  return { data, relief, width, height };
}
