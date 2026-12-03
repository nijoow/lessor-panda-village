/** pnpm exec node scripts/bake-meadow.mjs — bake the world albedo and close-up grass detail. */
import { createRequire } from "node:module";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Reuse the image codec that the existing scenery baking toolchain installs.
const require = createRequire(realpathSync(fileURLToPath(new URL("../node_modules/@gltf-transform/cli/package.json", import.meta.url))));
const sharp = require("sharp");
const asset = (name) => fileURLToPath(new URL(`../public/textures/ground/${name}`, import.meta.url));
const luma = [0.2126, 0.7152, 0.0722];
await sharp(asset("grass.png"))
  .resize(512, 512)
  .recomb([luma, luma, luma])
  .linear([0.44, 0.45, 0.35], [94, 101, 43])
  .webp({ quality: 83 })
  .toFile(asset("meadow.webp"));

// Bake the broad meadow light, wet banks and worn paths in world coordinates.
// A single albedo replaces transparent grass and dirt decals at runtime.
const { loadSource } = await import("./tests/helpers/load-source.mjs");
const { GROUND_SIZE: ground, GRASS_PATCHES, DIRT_PATCHES, STONE_PATHS, TREES, HOUSES, BENCHES, LANTERNS, SIGNS, NOTICE_BOARDS } = loadSource("src/constants/world/index.ts");
const { BENCH_SPEC, RIVER_BENCH_SPEC, benchSeatPosition } = loadSource("src/constants/world/objects.ts");
const { placePandaHouse } = loadSource("src/constants/world/house.ts");
const { FENCE_POST_RECORDS } = loadSource("src/components/world/environment/placements.ts");
const { BANK_EDGES } = loadSource("src/constants/world/groundCover.ts");
const width = 1536, height = 1152;
const minX = ground.centerX - ground.width / 2, minZ = ground.centerZ - ground.depth / 2;
const pixels = Buffer.alloc(width * height * 3);
const smooth = n => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t); };
const hex = color => [1, 3, 5].map(i => Number.parseInt(color.slice(i, i + 2), 16));
const ripple = (x, z) => Math.sin(x * 1.87 + z * 0.78) * 0.12 + Math.cos(z * 2.05 - x * 0.92) * 0.11;
const worldX = i => minX + (i + 0.5) / width * ground.width;
const worldZ = i => minZ + (i + 0.5) / height * ground.depth;
const source = await sharp(asset("grass.png")).resize(256, 256).greyscale().raw().toBuffer();

for (let row = 0; row < height; row++) {
  const z = worldZ(row);
  for (let column = 0; column < width; column++) {
    const x = worldX(column);
    // Warm straw on the open hill, cooler clover in the hollows. Deform the
    // coordinates first so the boundaries do not form repeating diagonal bands.
    const wx = x + 2.2 * Math.sin(z * 0.33) + 0.6 * Math.sin(x * 0.8 + z * 0.9);
    const wz = z + 1.8 * Math.cos(x * 0.26);
    const patch = Math.sin(wx * 0.29 + wz * 0.06) * Math.cos(wz * 0.24)
      + 0.43 * Math.sin(wx * 0.64 - wz * 0.35);
    const light = smooth(0.51 + 0.37 * patch);
    const grain = source[((row * 7 + column) & 255) * 256 + ((column * 9 - row * 3) & 255)] / 255 - 0.5;
    const p = (row * width + column) * 3;
    pixels[p] = 112 + 67 * light + 10 * grain;
    pixels[p + 1] = 145 + 38 * light + 9 * grain;
    pixels[p + 2] = 79 + 19 * light + 5 * grain;
  }
}
function visit(left, right, top, bottom, sample) {
  const firstX = Math.max(0, Math.floor((left - minX) / ground.width * width));
  const lastX = Math.min(width, Math.ceil((right - minX) / ground.width * width));
  const firstZ = Math.max(0, Math.floor((top - minZ) / ground.depth * height));
  const lastZ = Math.min(height, Math.ceil((bottom - minZ) / ground.depth * height));
  for (let row = firstZ; row < lastZ; row++) for (let column = firstX; column < lastX; column++) {
    sample(worldX(column), worldZ(row), row * width + column);
  }
}
function paint(left, right, top, bottom, tint, opacityAt) {
  visit(left, right, top, bottom, (x, z, i) => {
    const opacity = opacityAt(x, z);
    if (opacity <= 0) return;
    const p = i * 3;
    for (let ch = 0; ch < 3; ch++) pixels[p + ch] += (tint[ch] - pixels[p + ch]) * opacity;
  });
}
function blot(x, z, rx, rz, tint, strength) {
  paint(x - rx * 1.12, x + rx * 1.12, z - rz * 1.12, z + rz * 1.12, tint,
    (px, pz) => strength * smooth((1 - Math.hypot((px - x) / rx, (pz - z) / rz) + ripple(px, pz) * 0.18) * 2));
}
for (const patch of GRASS_PATCHES) {
  const shade = patch.cover === "bamboo";
  blot(patch.x, patch.z, patch.width * 0.64, patch.depth * 0.64,
    shade ? [101, 134, 107] : hex(patch.color), shade ? 0.78 : patch.opacity * 0.34);
}
// Broken groups of brush marks at readable scale. They are baked once and
// share the one ground draw with the paths, even at the lowest quality.
let seed = 0x52e9;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
function brush(cx, cz, length, halfWidth, angle, tint, strength) {
  const dx = Math.cos(angle), dz = Math.sin(angle), bound = length + halfWidth;
  paint(cx - bound, cx + bound, cz - bound, cz + bound, tint, (x, z) => {
    const u = ((x - cx) * dx + (z - cz) * dz) / length;
    const v = (-(x - cx) * dz + (z - cz) * dx) / halfWidth;
    return strength * smooth((1 - u * u - v * v) * 2.8);
  });
}
for (const tree of TREES) {
  const radius = tree.scale ?? 1;
  blot(tree.x, tree.z, 1.85 * radius, 1.42 * radius, [84, 114, 76], 0.59);
  blot(tree.x, tree.z, 0.56 * radius, 0.53 * radius, [123, 109, 77], 0.79);
}
for (let i = 0; i < ground.width * ground.depth * 0.29; i++) {
  const x = minX + random() * ground.width, z = minZ + random() * ground.depth;
  const heading = Math.sin(z * 0.45 + x * 0.19) * 0.95;
  const tint = random() < 0.54 ? [87, 121, 72] : [201, 198, 112];
  const count = 2 + Math.floor(random() * 4);
  for (let j = 0; j < count; j++) {
    brush(x + (random() - 0.5) * 1.18, z + (random() - 0.5) * 0.7,
      0.15 + random() * 0.35, 0.075 + random() * 0.13, heading + 0.45 * random(), tint, 0.29);
  }
}
function stroke(ax, az, bx, bz, radius, tint, strength) {
  const dx = bx - ax, dz = bz - az, length2 = dx * dx + dz * dz || 1;
  const outer = radius + 0.65;
  paint(Math.min(ax, bx) - outer, Math.max(ax, bx) + outer, Math.min(az, bz) - outer, Math.max(az, bz) + outer,
    tint, (x, z) => {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2));
      const dist = Math.hypot(x - ax - t * dx, z - az - t * dz);
      return strength * smooth((radius + ripple(x, z) - dist) / (radius * 0.68));
    });
}
for (const { a, b } of BANK_EDGES) stroke(a.x, a.z, b.x, b.z, 1.9, [137, 140, 112], 0.56);
for (const p of DIRT_PATCHES) blot(p.x, p.z, p.radius * 1.17, p.radius, [182, 153, 102], 0.63);

// Unify the trail segments before painting. Intersections and the bridge toes
// keep one uninterrupted bed of earth even where several paths meet.
const trail = new Float32Array(width * height);
trail.fill(-Infinity);
for (const { start: [ax, az], end: [bx, bz], width: pathWidth = 2 } of STONE_PATHS) {
  const radius = pathWidth * 0.66;
  const reach = radius + 0.8, dx = bx - ax, dz = bz - az;
  const length2 = dx * dx + dz * dz || 1;
  visit(Math.min(ax, bx) - reach, Math.max(ax, bx) + reach, Math.min(az, bz) - reach, Math.max(az, bz) + reach,
    (x, z, i) => {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2));
      const dist = Math.hypot(x - ax - dx * t, z - az - dz * t);
      trail[i] = Math.max(trail[i], radius - dist + ripple(x, z));
    });
}
const edge = [162, 146, 93], clay = [201, 167, 115];
for (let i = 0; i < trail.length; i++) {
  const dist = trail[i];
  if (dist < -0.32) continue;
  const col = i % width, row = Math.floor(i / width);
  const x = worldX(col), z = worldZ(row);
  const opacity = smooth((dist + 0.32) / 0.48);
  const worn = smooth((dist - 0.02) / 0.68);
  const fleck = 4.5 * Math.sin(x * 3.5 + Math.sin(z * 5.9)) * Math.cos(z * 2.6)
    + source[(row & 255) * 256 + (col & 255)] * 0.07 - 8;
  for (let ch = 0; ch < 3; ch++) {
    const tint = edge[ch] + (clay[ch] - edge[ch]) * worn + fleck;
    pixels[i * 3 + ch] += (tint - pixels[i * 3 + ch]) * opacity;
  }
}
// Short-range, non-directional contact at the base of fixed objects. Use the
// strongest contact at each texel so adjacent fence posts do not double up.
const occlusion = new Uint8Array(width * height);
function contact(cx, cz, halfX, halfZ, rotation, feather, amount) {
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  const bound = Math.hypot(halfX, halfZ) + feather;
  visit(cx - bound, cx + bound, cz - bound, cz + bound, (x, z, i) => {
    const dx = x - cx, dz = z - cz;
    const beyondX = Math.max(0, Math.abs(dx * cos - dz * sin) - halfX);
    const beyondZ = Math.max(0, Math.abs(dx * sin + dz * cos) - halfZ);
    const weight = smooth(1 - Math.hypot(beyondX, beyondZ) / feather);
    occlusion[i] = Math.max(occlusion[i], amount * weight * 255);
  });
}
for (const { position: [x, , z], scale, rotation = 0 } of HOUSES) {
  for (const f of placePandaHouse(x, z, scale ?? 1, rotation).footprints) {
    // The collision envelope has a 12 cm walking buffer beyond actual masonry.
    contact(f.centerX, f.centerZ, f.halfWidth - 0.12, f.halfDepth - 0.12, rotation, 0.69, 0.19);
  }
}
for (const bench of BENCHES) {
  const span = (bench.sharedWithRepa ? RIVER_BENCH_SPEC.width : BENCH_SPEC.width) / 2;
  contact(bench.x, bench.z, span - 0.12, BENCH_SPEC.depth * 0.38, bench.rotation, 0.42, 0.10);
  for (const side of [-1, 1]) for (const z of [-0.26, 0.26]) {
    const leg = benchSeatPosition(bench, side * (span - 0.24), z);
    contact(leg.x, leg.z, 0.08, 0.08, bench.rotation, 0.30, 0.22);
  }
  if (bench.sharedWithRepa) for (const { slot } of Object.values(RIVER_BENCH_SPEC.seats)) {
    const rest = benchSeatPosition(bench, slot, RIVER_BENCH_SPEC.footrestZ);
    contact(rest.x, rest.z, RIVER_BENCH_SPEC.footrestWidth * 0.43, 0.1, bench.rotation, 0.24, 0.15);
  }
}
for (const { x, z } of LANTERNS) contact(x, z, 0.25, 0.25, 0, 0.45, 0.23);
for (const { x, z } of [...SIGNS, ...FENCE_POST_RECORDS]) contact(x, z, 0.095, 0.095, 0, 0.32, 0.19);
for (const { x, z, rotation = 0 } of NOTICE_BOARDS) {
  for (const side of [-1, 1]) {
    contact(x + side * 1.045 * Math.cos(rotation), z - side * 1.045 * Math.sin(rotation),
      0.13, 0.13, rotation, 0.32, 0.20);
  }
}
for (let i = 0; i < occlusion.length; i++) {
  if (!occlusion[i]) continue;
  const gain = 1 - occlusion[i] / 255;
  for (let ch = 0; ch < 3; ch++) pixels[i * 3 + ch] *= gain;
}
await sharp(pixels, { raw: { width, height, channels: 3 } }).webp({ quality: 88 }).toFile(asset("walk-ground.webp"));
