import { BENCHES, BRIDGES, COLLISION_HOUSES, COLLISION_PONDS, DIRT_PATCHES, RIVERS, STONE_PATHS, isRiverWater } from "./index";
import { LEAF_CLEARING, RIVER_GATE, STONE_BEACH } from "./riverWalk";
import { insidePond } from "./pond";
import { onBridge, riverSections } from "./riverbanks";

const distanceToSegment = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
};

export function trailEdgeDistance(x: number, z: number) {
  let distance = Infinity;
  for (const { start, end, width = 2 } of STONE_PATHS) {
    distance = Math.min(distance, distanceToSegment(x, z, ...start, ...end) - width * 0.43);
  }
  return distance;
}

export const BANK_EDGES = RIVERS.flatMap(river => {
  const sections = riverSections(river);
  return sections.slice(1).flatMap((b, i) => {
    const a = sections[i];
    return (["left", "right"] as const).map(side => ({
      a: a[side], b: b[side], direction: Math.atan2(b.x - a.x, b.z - a.z),
      awayX: (side === "left" ? -1 : 1) * a.nx, awayZ: (side === "left" ? -1 : 1) * a.nz,
    }));
  });
});

export function openForGrass(x: number, z: number) {
  if (isRiverWater(x, z) || BRIDGES.some(b => onBridge(b, x, z)) || trailEdgeDistance(x, z) < 0.33) return false;
  if ([RIVER_GATE, LEAF_CLEARING, STONE_BEACH].some(p => Math.hypot(x - p.x, z - p.z) < 1.65)) return false;
  if (BENCHES.some(p => Math.hypot(x - p.x, z - p.z) < 2.3)) return false;
  if (COLLISION_HOUSES.some(h => x >= h.minX - 0.5 && x <= h.maxX + 0.5 && z >= h.minZ - 0.5 && z <= h.maxZ + 0.5)) return false;
  if (COLLISION_PONDS.some(p => insidePond(p, x, z, 0.65))) return false;
  return !DIRT_PATCHES.some(p => Math.hypot(x - p.x, z - p.z) < p.radius * 0.83);
}
