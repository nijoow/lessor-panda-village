// Retain the classic Meshy UVs and markings. Local details are baked in rest
// space so the scarf hem and eye reflections line up across the atlas islands.
import { createRequire } from "node:module";
import { MathUtils } from "three";
const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));
const { lerp } = MathUtils;
const smooth = (a, b, x) => MathUtils.smoothstep(x, a, b);

function shadeAtlas(data) {
  const rgb = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    // Bring the dyed red cloth into the same warm palette as its fur, retaining
    // the modeled folds. Lift deep browns and warm the near-white cheek bib.
    const cloth = smooth(75, 146, r) * (1 - smooth(0.16, 0.39, g / Math.max(1, r)));
    rgb[i] = lerp(12 + r * 0.929, 62 + r * 0.59, cloth);
    rgb[i + 1] = lerp(9 + g * 0.929, 22 + r * 0.147 + g * 0.18, cloth);
    rgb[i + 2] = lerp(10 + b * 0.879, 23 + r * 0.112 + b * 0.15, cloth);
  }
  return rgb;
}

function detail(rgb, offset, original, x, y, z) {
  const r = original[offset],
    g = original[offset + 1],
    b = original[offset + 2];
  let color, amount;
  const side = Math.abs(x);
  if (y < 0.33 && z > 0.29 && side > 0.065) {
    // Warm toe fur separates each paw from the cocoa leg in the game camera.
    const toes = smooth(0.4, 0.7, z);
    amount = (1 - smooth(0.075, 0.23 + 0.042 * toes, y)) * (0.49 + 0.35 * toes);
    color = [106 + r * 0.13, 64 + g * 0.17, 49 + b * 0.15];
    // The four toe beans and central pad are painted on the actual underside,
    // following the mesh's curved boundary; they stay in one material at every LOD.
    if (y < 0.061) {
      const dx = side - 0.283;
      let pad = 1 - smooth(0.8, 1, Math.hypot(dx / 0.079, (z - 0.511) / 0.056));
      for (const offsetX of [-0.089, -0.03, 0.03, 0.089]) {
        const centerZ = 0.624 - 0.029 * (Math.abs(offsetX) / 0.09) ** 2;
        pad = Math.max(pad, 1 - smooth(0.77, 1, Math.hypot((dx - offsetX) / 0.026, (z - centerZ) / 0.034)));
      }
      const blend = pad * (1 - smooth(0.027, 0.061, y));
      color = color.map((v, k) => lerp(v, [185, 119, 99][k], blend));
      amount = Math.max(amount, blend);
    }
  } else if (side > 0.46 && z > 0.17 && z < 0.83 && y > 0.48 && y < 1.38 && r < 130 && g < 89) {
    // Remove the baked-in shadow of the original fused mitten from the exposed side.
    amount = smooth(0.46, 0.61, side) * smooth(0.48, 0.64, y) * (1 - smooth(1.21, 1.38, y)) * 0.92;
    color = [66 + r * 0.08, 36 + g * 0.1, 31 + b * 0.11];
  } else if (z > 1.05 && y > 1.863 && y < 2.028 && Math.abs(Math.abs(x) - 0.248) < 0.083) {
    const dx = x - Math.sign(x) * 0.248,
      dy = y - 1.946;
    const bead = 1 - smooth(20, 62, Math.max(r, g, b));
    if (!bead) return;
    const amber = (1 - smooth(-0.063, 0.015, dy)) * 0.78;
    const highlight = 1 - smooth(0.011, 0.018, Math.hypot(dx + 0.015, dy - 0.026));
    const bounce = 1 - smooth(0.004, 0.009, Math.hypot(dx - 0.022, dy + 0.029));
    color = [29 + amber * 48, 22 + amber * 20, 24 + amber * 8].map((c, k) =>
      lerp(lerp(c, [255, 247, 221][k], highlight), [183, 126, 82][k], bounce),
    );
    amount = bead;
  } else if (z > 1.27 && Math.abs(x) < 0.09 && y > 1.697 && y < 1.836) {
    const velvet = 1 - smooth(20, 75, Math.max(r, g, b));
    const glint = Math.exp(-(((x + 0.018) / 0.037) ** 2 + ((y - 1.802) / 0.012) ** 2));
    color = [45 + glint * 67, 31 + glint * 51, 31 + glint * 43];
    amount = velvet;
  } else if (z > 1.19 && Math.abs(x) < 0.102 && y > 1.596 && y < 1.69) {
    // Two shallow curves follow the sides of the muzzle.
    const side = Math.abs(x),
      t = side / 0.097;
    const lip = 1.661 - 0.021 * Math.sin(Math.PI * t) + 0.003 * t;
    amount = (1 - smooth(0.004, 0.009, Math.abs(y - lip))) * (1 - smooth(0.074, 0.098, side)) * 0.86;
    color = [80, 45, 39];
  } else if (z > 0.72 && y > 0.89 && y < 1.46 && r > 105 && r > 3 * g && r > 2.3 * b) {
    const side = Math.sqrt(x * x + 0.0004);
    const hem = 0.955 + 0.77 * side;
    const line = 1 - smooth(0.0035, 0.008, Math.abs(y - hem));
    // A single row of warm running stitches follows the V, inside the folded edge.
    const stitch = smooth(-0.55, 0.1, Math.cos(side * 215)) * line;
    const fold = Math.exp(-(((y - hem + 0.02) / 0.012) ** 2));
    color = [235, 168, 112];
    for (let k = 0; k < 3; k++) rgb[offset + k] *= 1 - 0.085 * fold;
    amount = 0.78 * stitch;
  } else return;
  for (let k = 0; k < 3; k++) rgb[offset + k] = lerp(rgb[offset + k], color[k], amount);
}

export async function buildClassicCoat(source, { points, texcoords, indices }) {
  const image = source.json.images[0],
    view = source.json.bufferViews[image.bufferView];
  const start = view.byteOffset ?? 0;
  const {
    data,
    info: { width, height },
  } = await sharp(source.bin.subarray(start, start + view.byteLength))
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const rgb = shadeAtlas(data);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i],
      ib = indices[i + 1],
      ic = indices[i + 2];
    const a = points[ia],
      b = points[ib],
      c = points[ic];
    if (Math.max(a.z, b.z, c.z) < 0.17 || Math.min(a.y, b.y, c.y) > 2.04) continue;
    const ax = texcoords[2 * ia] * width - 0.5,
      ay = texcoords[2 * ia + 1] * height - 0.5;
    const bx = texcoords[2 * ib] * width - 0.5,
      by = texcoords[2 * ib + 1] * height - 0.5;
    const cx = texcoords[2 * ic] * width - 0.5,
      cy = texcoords[2 * ic + 1] * height - 0.5;
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(det) < 1e-6) continue;
    const maxX = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)));
    const maxY = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)));
    for (let py = Math.max(0, Math.ceil(Math.min(ay, by, cy))); py <= maxY; py++) {
      for (let px = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); px <= maxX; px++) {
        const u = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det;
        const v = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det,
          w = 1 - u - v;
        if (Math.min(u, v, w) < 0) continue;
        detail(
          rgb,
          (py * width + px) * 3,
          data,
          u * a.x + v * b.x + w * c.x,
          u * a.y + v * b.y + w * c.y,
          u * a.z + v * b.z + w * c.z,
        );
      }
    }
  }
  return { data: rgb, width, height };
}
