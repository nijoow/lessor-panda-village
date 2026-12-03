import * as THREE from "three";
import { STONE_BEACH } from "@/constants/world/riverWalk";
import { riverSections } from "@/constants/world/riverbanks";
import type { RiverSpec } from "@/constants/world/types";
import { staticInstance, type StaticInstanceRecord } from "./instanceData";

// Dry lip, damp gravel, submerged shelf, channel. Positive and negative banks
// use different bar lengths so the stream does not have two parallel borders.
const BED_BANDS = [-1.25, -1.08, -1, -0.73, -0.3, 0, 0.3, 0.73, 1, 1.08, 1.25];
const BED = ["#afa581", "#d1bf95", "#ac987a", "#c2b38c", "#979c81", "#738e83",
  "#989f85", "#c9b997", "#ad997e", "#d7c49e", "#afa886"];
const WATER_BANDS = [-1, -0.73, -0.34, 0, 0.34, 0.73, 1];
const WATER = ["#ffe8b9", "#eee6ad", "#d8edce", "#c0e1d1", "#d9eecb", "#e5eab5", "#f7e2b6"];

function gravelBar(along: number, side: number) {
  const phase = Math.sin(along * 0.31 + side * 2.4) + 0.56 * Math.sin(along * 0.63 - side);
  return THREE.MathUtils.smoothstep(phase, -0.66, 1.18);
}

export function buildRiverRibbon(river: RiverSpec, bed: boolean) {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const sections = riverSections(river);
  const bands = bed ? BED_BANDS : WATER_BANDS;
  const palette = (bed ? BED : WATER).map(c => new THREE.Color(c));
  let along = 0;
  sections.forEach((section, i) => {
    if (i) along += Math.hypot(section.x - sections[i - 1].x, section.z - sections[i - 1].z);
    bands.forEach((band, j) => {
      const side = Math.sign(band), fraction = Math.abs(band);
      const bar = gravelBar(along, side);
      // The submerged shelf reaches towards midstream where gravel has accumulated.
      // Both strips meet on the same authored bank, including the collision edge.
      let offset = band * section.half;
      if (fraction > 1) offset = side * (section.half + (fraction - 1) * (0.8 + 4 * bar));
      if (fraction === 0.73) offset -= side * section.half * 0.15 * bar;
      const elevation = bed ? Math.max(0, 1 - Math.abs(1 - fraction) * 4) * (0.054 + bar * 0.044) : 0;
      positions.push(section.x + section.nx * offset, elevation, section.z + section.nz * offset);
      const light = 0.98 + 0.065 * Math.sin(along * 0.29 + band * 2.3);
      const { r, g, b } = palette[j];
      const alpha = THREE.MathUtils.lerp(0.98, 0.35, fraction * fraction);
      colors.push(r * light, g * light, b * light, bed ? 1 : alpha);
      uvs.push((band + 1) / 2, along / 12.8);
      if (i && j < bands.length - 1) {
        const a = (i - 1) * bands.length + j, next = a + bands.length;
        indices.push(a, a + 1, next, a + 1, next + 1, next);
      }
    });
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

// Three folded leaves spring from the same submerged foot as the cattail stalk.
export function reedStalkGeometry() {
  const stalk = new THREE.CylinderGeometry(0.025, 0.038, 1.15, 6);
  const points = Array.from(stalk.attributes.position.array);
  const colors: number[] = [], indices = Array.from(stalk.index!.array);
  for (let i = 0; i < stalk.attributes.position.count; i++) colors.push(0.42, 0.48, 0.17);
  for (const [angle, reach, height] of [[0.2, 0.24, 0.88], [2.4, 0.35, 0.64], [4.1, 0.28, 0.76]]) {
    const first = points.length / 3;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    for (const [out, up, across, tint] of [
      [0, 0, 0, 0.58], [0.18, 0.52, -0.048, 0.78], [0.14, 0.58, 0, 1.05],
      [0.18, 0.52, 0.048, 0.89], [0.68, 0.94, -0.026, 0.92], [0.64, 0.97, 0, 1.12],
      [0.68, 0.94, 0.026, 0.98], [1, 1, 0, 1.2],
    ]) {
      points.push(out * reach * dx - across * dz, -0.55 + up * height, out * reach * dz + across * dx);
      colors.push(0.24 * tint, 0.39 * tint, 0.15 * tint);
    }
    for (const n of [0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 4, 7, 5, 5, 7, 6]) indices.push(first + n);
  }
  stalk.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export const RIVER_BED_Y = 0.005;

// Read the rendered bank triangles at each root. Only the station and its
// immediate neighbours can contain a pebble, including a cluster at a bend.
function gravelBedSampler(bed: THREE.BufferGeometry) {
  const positions = bed.getAttribute("position"), indices = bed.getIndex()!;
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), point = new THREE.Vector3();
  const perSpan = (BED_BANDS.length - 1) * 6;
  return (section: number, x: number, z: number) => {
    ray.origin.set(x, 1, z);
    const end = Math.min((section + 2) * perSpan, indices.count);
    for (let i = Math.max(section - 1, 0) * perSpan; i < end; i += 3) {
      a.fromBufferAttribute(positions, indices.getX(i));
      b.fromBufferAttribute(positions, indices.getX(i + 1));
      c.fromBufferAttribute(positions, indices.getX(i + 2));
      if (ray.intersectTriangle(a, b, c, true, point)) return point.y + RIVER_BED_Y;
    }
    return -0.01;
  };
}

const DRY_COBBLES = ["#b4af9d", "#aca594", "#c4b39f", "#9daa9c", "#a3a9a6"];
const WET_COBBLES = ["#99a4a0", "#acac9b", "#9aa9a8", "#acaa9a"];

export function riverbankProps(river: RiverSpec, bedGeometry?: THREE.BufferGeometry) {
  const bed = bedGeometry ?? buildRiverRibbon(river, true);
  const bedHeight = gravelBedSampler(bed);
  const reeds: StaticInstanceRecord[] = [], heads: StaticInstanceRecord[] = [];
  const stones: StaticInstanceRecord[] = [], wetStones: StaticInstanceRecord[] = [], stripedStones: StaticInstanceRecord[] = [];
  const sections = riverSections(river);
  let station = 0, along = 0;
  sections.slice(0, -1).forEach((a, i) => {
    const b = sections[i + 1], length = Math.hypot(b.x - a.x, b.z - a.z);
    // Advance in metres, independently of curve tessellation.
    while ((station + 0.5) * 1.08 < along + length) {
      const t = ((station + 0.5) * 1.08 - along) / length;
      for (const side of [-1, 1]) {
        const bar = gravelBar((station + 0.5) * 1.08, side);
        const variation = Math.sin(station * 7.13 + side);
        const half = a.half + (b.half - a.half) * t;
        const nx = side * (a.nx + (b.nx - a.nx) * t), nz = side * (a.nz + (b.nz - a.nz) * t);
        const edgeX = a.x + (b.x - a.x) * t + nx * half, edgeZ = a.z + (b.z - a.z) * t + nz * half;
        const atBeach = 1 - THREE.MathUtils.smoothstep(Math.hypot(edgeX - STONE_BEACH.x, edgeZ - STONE_BEACH.z), 0.95, 2.9);
        const lateral = THREE.MathUtils.lerp((0.08 + 0.88 * variation) * (0.4 + 1.25 * bar),
          0.18 + 0.44 * variation, atBeach);
        const x = edgeX + nx * lateral, z = edgeZ + nz * lateral;
        const size = 0.22 + (0.42 + 0.45 * Math.max(bar, atBeach)) * (1 + Math.sin(station * 4.7 + side * 3.1)) / 2;
        const spin = station * 2.39 + side;
        if (station % 8 === 2 && lateral > -0.25) {
          const height = 0.8 + size;
          reeds.push(staticInstance({ position: [x, 0.55 * height, z], rotation: [0, spin, 0.07], scale: [1, height, 1] }));
          heads.push(staticInstance({ position: [x - 0.04 * height * Math.cos(spin), 1.15 * height, z + 0.04 * height * Math.sin(spin)],
            rotation: [0, spin, 0.07], scale: [1, height, 1] }));
        } else if (atBeach > 0.48 || bar > 0.57 || (bar > 0.08 && station % 9 === 0)) {
          const striped = atBeach > 0.48 && lateral > 0 && station % 2 === 0;
          const pebbleSize = striped ? THREE.MathUtils.clamp(size, 0.39, 0.61) : size;
          const wet = lateral <= 0;
          const bucket = striped ? stripedStones : wet ? wetStones : stones;
          const palette = wet ? WET_COBBLES : DRY_COBBLES;
          bucket.push(staticInstance({
            position: [x, bedHeight(i, x, z) - 0.03 * pebbleSize, z],
            rotation: [0, spin, 0.06 * variation],
            scale: [pebbleSize * (1.12 + 0.20 * variation), pebbleSize * (0.64 + 0.15 * variation), pebbleSize * 0.94],
            color: striped ? "#fffcf3" : palette[station % palette.length],
          }));
          if (Math.max(bar, atBeach) > 0.55 && station % 3 === 1) {
            const inward = 0.18 + size * 0.30;
            for (const shift of [-0.24, 0.18, 0.43]) {
              const small = size * (0.32 + Math.abs(shift) * 0.33);
              const offset = lateral - inward;
              const chipX = edgeX + nx * offset + (b.x - a.x) / length * shift;
              const chipZ = edgeZ + nz * offset + (b.z - a.z) / length * shift;
              const wetChip = offset <= 0, palette = wetChip ? WET_COBBLES : DRY_COBBLES;
              (wetChip ? wetStones : stones).push(staticInstance({
                position: [chipX, bedHeight(i, chipX, chipZ) - small * 0.025, chipZ],
                rotation: [0, spin + shift * 7, 0],
                scale: [small * 1.1, small * 0.61, small * 0.85],
                color: palette[(station + (shift > 0 ? 2 : 0)) % palette.length],
              }));
            }
          }
        }
      }
      station++;
    }
    along += length;
  });
  if (!bedGeometry) bed.dispose();
  return { reeds, heads, stones, wetStones, stripedStones };
}
