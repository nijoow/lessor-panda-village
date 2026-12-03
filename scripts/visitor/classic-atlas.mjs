// The original UV islands stay intact for the local player and nearby peers.
// At a distance the small palette lets UVs interpolate coat color across those islands.
import { createRequire } from "node:module";
import { MathUtils } from "three";
const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));
const width = 2048,
  height = 1792,
  tile = 240,
  x0 = height + 8,
  y0 = 8;
export const classicBodyU = height / width;
const armTileY = y0 + tile + 12;
const brushTileY = armTileY + tile + 12;
export function armUV(u, t) {
  return [(x0 + 1 + u * (tile - 2)) / width, (armTileY + 1 + t * (tile - 2)) / height];
}

export function brushUV(u, t) {
  return [(x0 + 1 + u * (tile - 2)) / width, (brushTileY + 1 + t * (tile - 2)) / height];
}

function brushPatch() {
  const pixels = Buffer.alloc(tile * tile * 3);
  const chestnut = [133, 64, 39], copper = [218, 139, 75];
  for (let y = 0; y < tile; y++) {
    const t = MathUtils.clamp((y - 1) / (tile - 2), 0, 1);
    for (let x = 0; x < tile; x++) {
      const azimuth = 2 * Math.PI * (x - 1) / (tile - 2);
      // Rings wrap the surface. Lighting, including along the underside, comes from the world.
      const wave = Math.cos(2 * Math.PI * (3.7 * t + 0.09) + 0.15 * Math.sin(azimuth + 4 * t));
      const band = MathUtils.smoothstep(wave, -0.58, 0.49);
      const nap = 1.5 * Math.sin(13 * azimuth + 129 * t) * Math.cos(7 * azimuth - 85 * t);
      const tip = MathUtils.smoothstep(t, 0.89, 0.98);
      for (let c = 0; c < 3; c++) {
        const ring = MathUtils.lerp(copper[c], chestnut[c], band);
        pixels[(y * tile + x) * 3 + c] = Math.round(MathUtils.lerp(ring, copper[c] + 8, tip) + nap);
      }
    }
  }
  return pixels;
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
      const fur = [108 - 26 * mitten + nap, 60 - 13 * mitten + nap, 43 - 6 * mitten + nap];
      pixels.set(
        fur.map((v, k) => Math.round(MathUtils.lerp(v, [161, 103, 88][k], pads * 0.86))),
        (y * tile + x) * 3,
      );
    }
  }
  return pixels;
}

export async function packClassicAtlas({ data, width: oldWidth, height: oldHeight }) {
  const side = 64,
    bins = new Uint32Array(side * side),
    blue = new Float64Array(bins.length);
  for (let i = 0; i < data.length; i += 3) {
    const k = (data[i + 1] >> 2) * side + (data[i] >> 2);
    bins[k]++;
    blue[k] += data[i + 2];
  }
  for (let i = 0; i < bins.length; i++) if (bins[i]) blue[i] /= bins[i];
  // Extend measured coat colors into empty bins. Interpolation between ginger,
  // cream, cloth and chocolate always samples a color from this character.
  for (let pass = 0; pass < side && bins.includes(0); pass++) {
    const previous = bins.slice();
    for (let i = 0; i < bins.length; i++) {
      if (previous[i]) continue;
      const neighbors = [i - side, i + side];
      if (i % side > 0) neighbors.push(i - 1);
      if (i % side < side - 1) neighbors.push(i + 1);
      const valid = neighbors.filter((k) => previous[k] > 0);
      if (valid.length) {
        blue[i] = valid.reduce((sum, k) => sum + blue[k], 0) / valid.length;
        bins[i] = 1;
      }
    }
  }
  const palette = Buffer.alloc(tile * tile * 3);
  for (let y = 0; y < tile; y++)
    for (let x = 0; x < tile; x++) {
      const r = Math.round((255 * x) / (tile - 1)),
        g = Math.round((255 * y) / (tile - 1));
      palette.set([r, g, blue[(g >> 2) * side + (r >> 2)]], 3 * (y * tile + x));
    }
  const body = await sharp(data, { raw: { width: oldWidth, height: oldHeight, channels: 3 } })
    .resize(height, height)
    .raw()
    .toBuffer();
  return sharp({ create: { width, height, channels: 3, background: "#553a30" } })
    .composite([
      { input: body, raw: { width: height, height, channels: 3 }, left: 0, top: 0 },
      { input: palette, raw: { width: tile, height: tile, channels: 3 }, left: x0, top: y0 },
      { input: forepawPatch(), raw: { width: tile, height: tile, channels: 3 }, left: x0, top: armTileY },
      { input: brushPatch(), raw: { width: tile, height: tile, channels: 3 }, left: x0, top: brushTileY },
    ])
    .jpeg({ quality: 94, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer();
}

export async function bakeDistancePaletteUVs(primitive) {
  const image = primitive.getMaterial().getBaseColorTexture().getImage();
  const pixels = await sharp(Buffer.from(image)).removeAlpha().raw().toBuffer();
  const texcoords = primitive.getAttribute("TEXCOORD_0"),
    uv = texcoords.getArray();
  const colors = new Float32Array(uv.length),
    samples = new Uint16Array(texcoords.getCount());
  const indices = primitive.getIndices().getArray();
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [indices[i], indices[i + 1], indices[i + 2]];
    const u = corners.reduce((sum, j) => sum + uv[j * 2], 0) / 3;
    const v = corners.reduce((sum, j) => sum + uv[j * 2 + 1], 0) / 3;
    for (const j of corners) {
      // Sample just inside each triangle, clear of the original UV seam.
      const x = Math.min(width - 1, Math.max(0, Math.floor((0.78 * uv[j * 2] + 0.22 * u) * width)));
      const y = Math.min(height - 1, Math.max(0, Math.floor((0.78 * uv[j * 2 + 1] + 0.22 * v) * height)));
      const pixel = (y * width + x) * 3;
      colors[j * 2] += pixels[pixel];
      colors[j * 2 + 1] += pixels[pixel + 1];
      samples[j]++;
    }
  }
  for (let i = 0; i < samples.length; i++) {
    const scale = (tile - 1) / (255 * Math.max(1, samples[i]));
    uv[2 * i] = (x0 + 0.5 + colors[i * 2] * scale) / width;
    uv[2 * i + 1] = (y0 + 0.5 + colors[i * 2 + 1] * scale) / height;
  }
}
