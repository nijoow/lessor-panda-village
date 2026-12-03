import * as THREE from "three";
import { POND_SHORELINE } from "@/constants/world/pond";
import { createShorePebbleGeometry } from "./stoneGeometry";

export const POND_WATER_Y = 0.076;
const TAU = 2 * Math.PI;

function draft() {
  return { positions: [] as number[], colors: [] as number[], indices: [] as number[] };
}

type Surface = ReturnType<typeof draft>;

function vertex(surface: Surface, x: number, y: number, z: number, tint: THREE.Color, alpha = 1) {
  const i = surface.positions.length / 3;
  surface.positions.push(x, y, z);
  surface.colors.push(tint.r, tint.g, tint.b, alpha);
  return i;
}

function geometry(surface: Surface) {
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(surface.positions, 3));
  result.setAttribute("color", new THREE.Float32BufferAttribute(surface.colors, 4));
  result.setIndex(surface.indices);
  result.computeVertexNormals();
  result.computeBoundingSphere();
  return result;
}

// The broad sandy shelf enters from the footpath. A second, narrower shelf
// catches light in the northeast cove. The ground underneath is at -0.01.
export function pondBasin(water: boolean) {
  const surface = draft(), tint = new THREE.Color();
  const count = POND_SHORELINE.length;
  const rings = water ? [0.26, 0.51, 0.73, 0.90, 1] : [0.51, 0.73, 0.90, 1, 1.04, 1.10, 1.17];
  const palette = (water
    ? ["#669e9e", "#75adaa", "#73a8a3", "#8abbb0", "#b4c8a8", "#b7c4a5"]
    : ["#839688", "#9ba08c", "#acaa8c", "#c1b08c", "#ab9979", "#bcaa88", "#a9a17d", "#a2a383"]
  ).map(hex => new THREE.Color(hex));
  const alpha = water ? [0.93, 0.94, 0.90, 0.79, 0.54, 0.38] : [1, 1, 1, 1, 1, 1, 0.82, 0];
  const elevation = [0.011, 0.013, 0.027, 0.044, POND_WATER_Y - 0.002, 0.091, 0.046, 0.004];
  const turf = new THREE.Color("#8e9b71");
  const cx = 0.07, cz = 0.31;
  vertex(surface, cx, water ? POND_WATER_Y : elevation[0], cz, palette[0], alpha[0]);
  rings.forEach((band, row) => {
    POND_SHORELINE.forEach((p, i) => {
      const angle = TAU * i / count;
      const shoal = Math.exp(-4 * (1 - Math.cos(angle - 3.20))) + 0.70 * Math.exp(-5 * (1 - Math.cos(angle + 0.74)));
      const fraction = band > 1 ? 1 + (band - 1) * (0.38 + 1.02 * shoal + 0.12 * Math.sin(5 * angle))
        : band - 0.56 * Math.sin(Math.PI * band) * band * shoal;
      const x = cx + (p.x - cx) * fraction, z = cz + (p.z - cz) * fraction;
      // Broad, irregular reflections cut across the depth bands.
      const reflected = Math.exp(-1.3 * (x + 0.85 + 0.42 * z) ** 2 - 0.65 * (z + 1.05) ** 2);
      const mottling = (Math.sin(3.4 * x + z) + 0.5 * Math.sin(6.1 * z - x)) * (water ? 0.022 : 0.043);
      tint.copy(palette[row + 1]).multiplyScalar(1 + mottling - (water ? 0.29 : 0.08) * reflected);
      // Grass reaches the water in short stretches between exposed shoulders.
      // Only the banks opposite those low stretches stand above the waterline.
      const grassy = THREE.MathUtils.smoothstep(Math.cos(3 * angle - 0.9) + 0.6 * Math.sin(5 * angle), -0.8, 0.95);
      if (!water && band >= 0.90) tint.lerp(turf, grassy * (band >= 1 ? 0.60 : 0.17));
      const y = water ? POND_WATER_Y : elevation[row + 1] +
        (band === 1.04 ? 0.032 * (1 - grassy) - 0.024 * grassy : 0);
      const id = vertex(surface, x, y, z, tint, alpha[row + 1]);
      const next = i === count - 1 ? id - i : id + 1;
      if (row === 0) surface.indices.push(0, next, id);
      else surface.indices.push(id - count, next, id, id - count, next - count, next);
    });
  });
  return geometry(surface);
}

function lilyPad(surface: Surface, x: number, z: number, radius: number, turn: number, hex: string) {
  const base = new THREE.Color(hex), tint = new THREE.Color();
  const sectors = 30, y = POND_WATER_Y + 0.012;
  const center = vertex(surface, x, y, z, tint.copy(base).multiplyScalar(0.72));
  // The radial cleft reaches the stalk. The paired edges curl up at its mouth.
  for (let i = 0; i <= sectors; i++) {
    const a = 0.19 + (TAU - 0.43) * i / sectors;
    const lobe = 1 + 0.045 * Math.cos(3 * a) + 0.035 * Math.sin(5 * a + turn);
    const fold = Math.abs(Math.cos(3.5 * a));
    for (const f of [0.44, 1]) {
      const dx = radius * (f * lobe * Math.cos(a) - 0.13 * f);
      const dz = radius * f * lobe * Math.sin(a) * 0.89;
      const height = radius * f * (0.017 + 0.043 * fold + 0.12 * Math.max(0, Math.cos(a)) ** 7);
      tint.copy(base).multiplyScalar(0.85 + 0.14 * fold + 0.14 * Math.sin(a / 2) + (f === 1 ? 0.06 : 0));
      vertex(surface, x + dx * Math.cos(turn) - dz * Math.sin(turn), y + height,
        z + dx * Math.sin(turn) + dz * Math.cos(turn), tint);
    }
    if (i === 0) continue;
    const mid = center + 1 + i * 2;
    surface.indices.push(center, mid, mid - 2, mid - 2, mid + 1, mid - 1, mid - 2, mid, mid + 1);
  }
}

function waterLily(surface: Surface, x: number, z: number, size: number) {
  const tint = new THREE.Color();
  // Outer guard petals lie low on the water, then a shorter inner cup rises.
  for (const [count, length, width, height, phase, hex] of [
    [9, 0.235, 0.054, 0.065, 0.13, "#dcaaa5"],
    [8, 0.193, 0.057, 0.116, 0.49, "#f1d8c6"],
    [6, 0.115, 0.043, 0.135, 0.83, "#f9e7c9"],
    [7, 0.051, 0.017, 0.113, 1.17, "#dfad4e"],
  ] as const) {
    const base = new THREE.Color(hex);
    for (let i = 0; i < count; i++) {
      const a = phase + TAU * i / count;
      const add = (out: number, across: number, up: number, value: number) => vertex(surface,
        x + size * (out * Math.cos(a) - across * Math.sin(a)), POND_WATER_Y + 0.02 + size * up,
        z + size * (out * Math.sin(a) + across * Math.cos(a)), tint.copy(base).multiplyScalar(value));
      const start = add(0.009, 0, 0, 0.65);
      add(length * 0.45, -width, height * 0.46, 0.89);
      add(length * 0.50, 0, height * 0.24, 0.95);
      add(length * 0.45, width, height * 0.51, 1.10);
      add(length * 0.80, -width * 0.60, height * 0.82, 0.98);
      add(length * 0.84, 0, height * 0.69, 1.04);
      add(length * 0.80, width * 0.60, height * 0.83, 1.10);
      add(length, 0, height * (1 + 0.10 * Math.cos(3 * i)), 1.13);
      for (const n of [0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 5, 4, 2, 6, 5, 2, 3, 6, 4, 5, 7, 5, 6, 7])
        surface.indices.push(start + n);
    }
  }
}

export function pondPlants() {
  const surface = draft();
  for (const [x, z, radius, angle, color] of [
    [1.13, -0.92, 0.35, 2.00, "#89a770"], [1.65, -0.53, 0.28, 0.49, "#74976b"],
    [0.67, -0.44, 0.24, -1.85, "#98ae72"], [1.16, -0.27, 0.21, 0.26, "#698b68"],
    [0.71, -1.35, 0.15, -0.62, "#92a66e"],
    [-0.80, 1.11, 0.31, -2.40, "#78996c"], [-1.35, 0.89, 0.23, -0.61, "#91a971"],
    [-0.51, 1.53, 0.17, 2.41, "#819b67"],
  ] as const) lilyPad(surface, x, z, radius, angle, color);
  waterLily(surface, 1.47, -0.88, 1.06);
  waterLily(surface, -1.15, 1.25, 0.76);
  return geometry(surface);
}

export function pondRipples() {
  const surface = draft();
  const tint = new THREE.Color("#bfdcd0");
  // A few reflected sky crescents catch the edges of a pad or a half-wet stone.
  for (const [x, z, radius, start, arc] of [
    [1.20, -0.70, 0.95, -0.52, 0.92], [1.20, -0.70, 1.06, 0.20, 0.58],
    [-1.05, 1.08, 0.84, 0.38, 1.23], [-1.05, 1.08, 0.95, 1.21, 0.69],
    [1.95, 1.12, 0.42, 1.79, 1.54], [-0.64, -1.72, 0.65, 1.50, 1.29],
  ]) {
    for (let i = 0; i <= 18; i++) {
      const t = i / 18, angle = start + arc * t;
      const width = 0.005 + 0.018 * Math.sin(Math.PI * t);
      const a = vertex(surface, x + radius * Math.cos(angle), POND_WATER_Y + 0.004,
        z + radius * Math.sin(angle), tint, Math.sin(Math.PI * t));
      vertex(surface, x + (radius + width) * Math.cos(angle), POND_WATER_Y + 0.004,
        z + (radius + width) * Math.sin(angle), tint, Math.sin(Math.PI * t));
      if (i) surface.indices.push(a - 2, a, a - 1, a - 1, a, a + 1);
    }
  }
  return geometry(surface);
}

function bankSedge(surface: Surface, x: number, z: number, height: number, turn: number) {
  // Each folded blade leans out of the same low tussock in its own direction.
  const tint = new THREE.Color();
  for (let i = 0; i < 7; i++) {
    const a = turn + i * 2.40, h = height * (0.63 + 0.37 * Math.cos(i * 4.16) ** 2);
    const add = (reach: number, across: number, up: number, hex: string) => vertex(surface,
      x + h * (reach * Math.cos(a) - across * Math.sin(a)), 0.042 + h * up,
      z + h * (reach * Math.sin(a) + across * Math.cos(a)), tint.set(hex));
    const start = add(0, 0, 0, "#65784e");
    add(0.18, -0.09, 0.54, "#849054");
    add(0.23, 0, 0.58, "#afad69");
    add(0.18, 0.09, 0.54, "#8c9c60");
    add(0.58 + 0.16 * Math.sin(i), 0, 1, "#a4ab66");
    for (const n of [0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4]) surface.indices.push(start + n);
  }
}

export function pondShoreDetails() {
  const base = createShorePebbleGeometry();
  const position = base.getAttribute("position"), color = base.getAttribute("color");
  const surface = draft(), tint = new THREE.Color();
  // Small gravel families tuck against the far and east banks. The path-facing
  // bank already has two larger village boulders and stays otherwise open.
  for (const [sector, fraction, width, height, turn] of [
    [8, 0.97, 0.56, 0.35, 0.37], [10, 0.91, 0.33, 0.24, 1.10], [7, 0.86, 0.21, 0.17, 1.9],
    [9, 1.04, 0.18, 0.13, 2.26], [56, 0.97, 0.50, 0.34, 2.07], [58, 0.93, 0.29, 0.19, 0.72],
    [57, 0.86, 0.20, 0.13, 0.12], [26, 0.92, 0.27, 0.20, 1.95],
    [55, 0.91, 0.12, 0.10, 0.47], [55, 0.85, 0.09, 0.10, 0.88], [8, 0.81, 0.12, 0.09, 1.94],
  ]) {
    const p = POND_SHORELINE[sector], from = surface.positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) * width, z = position.getZ(i) * width;
      const y = 0.022 + position.getY(i) * height;
      tint.set(y < POND_WATER_Y + 0.015 ? "#92998c" : "#bdb39b");
      tint.r *= color.getX(i); tint.g *= color.getY(i); tint.b *= color.getZ(i);
      vertex(surface, p.x * fraction + x * Math.cos(turn) - z * Math.sin(turn), y,
        p.z * fraction + x * Math.sin(turn) + z * Math.cos(turn), tint);
    }
    for (const i of base.index?.array ?? Array.from({ length: position.count }, (_, i) => i)) surface.indices.push(from + i);
  }
  base.dispose();
  for (const [sector, fraction, height, angle] of [
    [9, 1.045, 0.37, 1.05], [10, 1.065, 0.21, 2.44], [56, 1.035, 0.29, 0.39], [33, 1.04, 0.23, 1.70],
  ]) {
    const p = POND_SHORELINE[sector];
    bankSedge(surface, p.x * fraction, p.z * fraction, height, angle);
  }
  return geometry(surface);
}
