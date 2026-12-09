// Keep the reference face's painted UV islands. Small gloss masks follow the
// actual eye and nose vertices, so the nearby dark cheek stripes stay matte.
import { createRequire } from "node:module";
import { MathUtils } from "three";
const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));
const mix = MathUtils.lerp;
const smooth = (a, b, x) => MathUtils.smoothstep(x, a, b);

export async function buildClassicCoat(source, { points, texcoords, indices }) {
  const material = source.json.materials[source.json.meshes[0].primitives[0].material];
  const texture = source.json.textures[material.pbrMetallicRoughness.baseColorTexture.index];
  const image = source.json.images[texture.source ?? texture.extensions.EXT_texture_webp.source];
  const view = source.json.bufferViews[image.bufferView], start = view.byteOffset ?? 0;
  const { data: original, info: { width, height } } = await sharp(source.bin.subarray(start, start + view.byteLength))
    .removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const data = Buffer.alloc(original.length), finish = Buffer.alloc(width * height, 225);
  for (let i = 0; i < data.length; i += 3) {
    const r = original[i], g = original[i + 1], b = original[i + 2];
    const cloth = smooth(75, 146, r) * (1 - smooth(0.16, 0.39, g / Math.max(1, r)));
    data[i] = mix(12 + r * 0.929, 62 + r * 0.59, cloth);
    data[i + 1] = mix(9 + g * 0.929, 22 + r * 0.147 + g * 0.18, cloth);
    data[i + 2] = mix(10 + b * 0.879, 23 + r * 0.112 + b * 0.15, cloth);
  }
  const ginger = [0, 0, 0];
  let samples = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i], ib = indices[i + 1], ic = indices[i + 2];
    const a = points[ia], b = points[ib], c = points[ic];
    if (Math.max(a.z, b.z, c.z) < 0.89 || Math.max(a.y, b.y, c.y) < 1.59 || Math.min(a.y, b.y, c.y) > 2.40) continue;
    const ax = texcoords[2 * ia] * width - 0.5, ay = texcoords[2 * ia + 1] * height - 0.5;
    const bx = texcoords[2 * ib] * width - 0.5, by = texcoords[2 * ib + 1] * height - 0.5;
    const cx = texcoords[2 * ic] * width - 0.5, cy = texcoords[2 * ic + 1] * height - 0.5;
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(det) < 1e-6) continue;
    const maxX = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)));
    const maxY = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)));
    for (let py = Math.max(0, Math.ceil(Math.min(ay, by, cy))); py <= maxY; py++) {
      for (let px = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); px <= maxX; px++) {
        const u = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det;
        const v = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det, w = 1 - u - v;
        if (Math.min(u, v, w) < 0) continue;
        const x = u * a.x + v * b.x + w * c.x, y = u * a.y + v * b.y + w * c.y, z = u * a.z + v * b.z + w * c.z;
        const side = Math.abs(x), j = py * width + px, off = 3 * j;
        if (side < 0.12 && y > 2.27 && y < 2.37 && z > 0.90) {
          for (let k = 0; k < 3; k++) ginger[k] += data[off + k];
          samples++;
        }
        const darkest = Math.max(original[off], original[off + 1], original[off + 2]);
        let color, amount;
        if (z > 1.05 && y > 1.863 && y < 2.028 && Math.abs(side - 0.248) < 0.083) {
          const dx = x - Math.sign(x) * 0.248, dy = y - 1.946;
          const amber = (1 - smooth(-0.063, 0.015, dy)) * 0.78;
          const highlight = 1 - smooth(0.011, 0.018, Math.hypot(dx + 0.015, dy - 0.026));
          const bounce = 1 - smooth(0.004, 0.009, Math.hypot(dx - 0.022, dy + 0.029));
          amount = 1 - smooth(20, 62, darkest);
          color = [29 + amber * 48, 22 + amber * 20, 24 + amber * 8].map((v, k) =>
            mix(mix(v, [255, 247, 221][k], highlight), [183, 126, 82][k], bounce));
          // Brush over the thin UV-island borders even where the source eye has a baked glint.
          const disk = 1 - smooth(0.82, 1.12, Math.hypot(dx / 0.065, dy / 0.081));
          finish[j] = Math.min(finish[j], mix(225, 94, Math.max(amount, disk)));
        } else if (z > 1.27 && side < 0.09 && y > 1.697 && y < 1.836) {
          const glint = Math.exp(-(((x + 0.018) / 0.037) ** 2 + ((y - 1.802) / 0.012) ** 2));
          amount = 1 - smooth(20, 75, darkest);
          color = [45 + glint * 67, 31 + glint * 51, 31 + glint * 43];
          finish[j] = mix(225, 148, amount);
        } else if (z > 1.19 && side < 0.102 && y > 1.596 && y < 1.69) {
          const t = side / 0.097, lip = 1.661 - 0.021 * Math.sin(Math.PI * t) + 0.003 * t;
          amount = (1 - smooth(0.004, 0.009, Math.abs(y - lip))) * (1 - smooth(0.074, 0.098, side)) * 0.86;
          color = [80, 45, 39];
        } else continue;
        for (let k = 0; k < 3; k++) data[off + k] = mix(data[off + k], color[k], amount);
      }
    }
  }
  if (!samples) throw Error("The original forehead pigment was not found.");
  return { data, width, height, finish, ginger: ginger.map(sum => Math.round(sum / samples)) };
}
