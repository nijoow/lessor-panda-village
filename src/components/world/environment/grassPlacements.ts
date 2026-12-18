import { windHillHeight } from "@/constants/world/windPass";
import { GRASS_PATCHES, STONE_PATHS, WORLD_BOUNDS } from "@/constants/world";
import { BANK_EDGES, openForGrass, trailEdgeDistance } from "@/constants/world/groundCover";
import { staticInstance, type StaticInstanceRecord } from "./instanceData";
import type { GroundCoverKind } from "./grassGeometry";

const noise = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const tints = ["#fff5d5", "#e7eed2", "#e5e6c2", "#ffffff"];

// Scatter families share clumps; the inter-clump gaps stay open. Each leaf's
// transform is fixed at build time and never needs a per-frame update.
function groundCoverRecords() {
  const records: Record<GroundCoverKind, StaticInstanceRecord[]> = {
    meadow: [], sedge: [], understory: [], litter: [],
  };
  function tuft(kind: GroundCoverKind, x: number, z: number, seed: number, direction: number) {
    if (!openForGrass(x, z)) return;
    const edge = Math.max(0, Math.min(1, trailEdgeDistance(x, z) / 1.8));
    const size = 0.60 + noise(seed + 7.3) * 0.61;
    records[kind].push(staticInstance({
      position: [x, windHillHeight(x, z) + (kind === "litter" ? 0.014 : 0), z], rotation: [0, direction, 0],
      scale: [size * (0.8 + noise(seed + 2) * 0.35), size * (0.46 + 0.54 * edge), size],
      color: tints[Math.floor(noise(seed + 4) * tints.length)],
    }));
  }
  GRASS_PATCHES.forEach((patch, patchIndex) => {
    const shade = patch.cover === "bamboo";
    const count = Math.min(45, Math.ceil(patch.width * patch.depth * (shade ? 0.075 : 0.042)));
    for (let clump = 0; clump < count; clump++) {
      const seed = 65000 * (patchIndex + 1) + clump * 137;
      const x = patch.x + (noise(seed) - 0.5) * patch.width;
      const z = patch.z + (noise(seed + 1) - 0.5) * patch.depth;
      const members = 3 + Math.floor(noise(seed + 2) * 5);
      const axis = noise(seed + 3) * 2 * Math.PI;
      for (let i = 0; i < members; i++) {
        const plant = seed + 11 + i * 9;
        const a = axis + i * 2.4;
        const radius = Math.sqrt(noise(plant)) * (shade ? 1.45 : 2.1);
        const px = x + Math.cos(a) * radius, pz = z + Math.sin(a) * radius * 0.76;
        tuft(shade ? "understory" : "meadow", px, pz, plant, a + noise(plant + 1));
        if (shade && i % 2 === 0) tuft("litter", px - 0.5, pz + 0.6, plant + 2, a - 0.9);
      }
    }
  });
  // A broken fringe follows the stones even between adjacent meadow clumps.
  STONE_PATHS.forEach(({ start, end, width = 2 }, i) => {
    const dx = end[0] - start[0], dz = end[1] - start[1], length = Math.hypot(dx, dz);
    const count = Math.ceil(length / 2.8);
    for (let n = 0; n < count; n++) {
      const seed = 49000 + i * 90 + n * 5;
      const t = (n + 0.24 + noise(seed) * 0.5) / count;
      const side = n % 2 ? -1 : 1;
      const offset = (width * 0.5 + 0.64 + noise(seed + 1) * 0.45) * side;
      const x = start[0] + t * dx - offset * dz / length;
      const z = start[1] + t * dz + offset * dx / length;
      const shade = GRASS_PATCHES.some(p => p.cover === "bamboo" &&
        Math.abs(x - p.x) < p.width / 2 && Math.abs(z - p.z) < p.depth / 2);
      if (!shade) tuft("meadow", x, z, seed, Math.atan2(dx, dz) + noise(seed + 2));
    }
  });
  // Keep gravel windows along the bank. Leaves follow the authored downstream
  // tangent, even when width and direction change through a bend.
  BANK_EDGES.forEach(({ a, b, awayX, awayZ, direction }, i) => {
    if (b.z < WORLD_BOUNDS.minZ || a.z > WORLD_BOUNDS.maxZ || noise(941 + i) < 0.48) return;
    const along = 0.2 + 0.55 * noise(i + 30), members = 3 + Math.floor(noise(i + 8) * 4);
    for (let n = 0; n < members; n++) {
      const seed = 72000 + i * 31 + n * 5;
      const t = along + (noise(seed) - 0.5) * 0.58;
      const offset = 0.35 + noise(seed + 2) * 1.08;
      tuft("sedge", a.x + (b.x - a.x) * t + awayX * offset, a.z + (b.z - a.z) * t + awayZ * offset,
        seed, direction + (noise(seed + 1) - 0.5) * 0.72);
    }
  });
  return records;
}
export const GROUND_COVER_RECORDS = groundCoverRecords();
