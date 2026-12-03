// The continuous face map, fur tiles and feature palette share one material at every distance.
import { createRequire } from "node:module";
import { MathUtils } from "three";
const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));
const width = 2048,
  height = 1792,
  tile = 240,
  x0 = height + 8,
  y0 = 8;
export const faceAtlasWidth = height / width;
const featureColors = [[43,29,26],[60,36,30],[87,55,43],[93,51,39],[106,57,41],[135,77,53],
  [151,93,69],[218,183,152],[245,226,198],[247,230,203],[240,220,193],[231,209,179],[219,176,135],[255,245,223]];
export function featureUV([r,g]) {
  return [(x0 + 0.5 + (tile-1)*r/255)/width,(y0 + 0.5 + (tile-1)*g/255)/height];
}
const armTileY = y0 + tile + 12;
const coatTileY = armTileY + tile + 12;
const clothTileY = coatTileY + tile + 12;
export function armUV(u, t) {
  return [(x0 + 1 + u * (tile - 2)) / width, (armTileY + 1 + t * (tile - 2)) / height];
}

export function bodyUV(pigment, pads, brushLength) {
  const v = 0.12*(1-pads) + 0.86*brushLength;
  return [(x0 + 1 + pigment * (tile - 2)) / width, (coatTileY + 1 + v * (tile - 2)) / height];
}

export function kerchiefUV(heightOnFold, fold) {
  return [(x0 + 1 + heightOnFold * (tile - 2)) / width, (clothTileY + 1 + (fold + 1) * 0.5 * (tile - 2)) / height];
}

function coatPatch(cloth = false) {
  const pixels = Buffer.alloc(tile * tile * 3);
  const colors = [[64, 42, 34], [95, 62, 46], [132, 85, 60], [155, 86, 50], [195, 118, 66], [222, 155, 96]];
  for (let y = 0; y < tile; y++) {
    for (let x = 0; x < tile; x++) {
      const u = MathUtils.clamp((x-1)/(tile-2), 0, 1), v = MathUtils.clamp((y-1)/(tile-2), 0, 1);
      // Stripes are sampled in the texture along the welded brush's arc.
      // Interpolating the final stripe colors between vertices would blur and facet their edges.
      const t = MathUtils.clamp((v-0.12)/0.86,0,1);
      const phase = 2*Math.PI*(3.4*t+0.02) + 0.19*Math.sin(5*u+3*t);
      const ring = MathUtils.smoothstep(Math.cos(phase), -0.46, 0.49);
      const copper = 0.94 - 0.225*ring*(1-MathUtils.smoothstep(t,0.87,0.98));
      const f = MathUtils.lerp(u,copper,MathUtils.smoothstep(t,0.13,0.35))*(colors.length-1);
      const i = Math.min(colors.length-2, Math.floor(f));
      const hem = Math.exp(-(((u-0.055)/0.025)**2));
      const rgb = cloth ? [157+17*v+15*hem, 48+7*v+9*hem, 45+6*v+6*hem] : colors[i].map((c,k) =>
        MathUtils.lerp(MathUtils.lerp(c, colors[i+1][k], f-i), [166, 108, 94][k], Math.max(0,1-v/0.12)));
      pixels.set(rgb.map(Math.round), (y*tile+x)*3);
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
      const fur = [124 - 13 * mitten + nap, 79 - 11 * mitten + nap, 56 - 8 * mitten + nap];
      pixels.set(
        fur.map((v, k) => Math.round(MathUtils.lerp(v, [161, 103, 88][k], pads * 0.47))),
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
  for (const [r,g,b] of featureColors) {
    const k = (g >> 2) * side + (r >> 2);
    blue[k] += b * 4096;
    bins[k] += 4096;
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
      { input: coatPatch(), raw: { width: tile, height: tile, channels: 3 }, left: x0, top: coatTileY },
      { input: coatPatch(true), raw: { width: tile, height: tile, channels: 3 }, left: x0, top: clothTileY },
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
    // Preserve the continuous cheek, brow and smile map even on a distant peer.
    if (uv[2*i] <= faceAtlasWidth + 1e-6) continue;
    const scale = (tile - 1) / (255 * Math.max(1, samples[i]));
    uv[2 * i] = (x0 + 0.5 + colors[i * 2] * scale) / width;
    uv[2 * i + 1] = (y0 + 0.5 + colors[i * 2 + 1] * scale) / height;
  }
}
