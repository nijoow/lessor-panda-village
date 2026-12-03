import type { PondPlacement } from "./types";

const TURN = Math.PI * 2;
// Radii sweep from east towards south. The sheltered notch is in the northeast,
// and the shallower west end meets the village footpath between the boulders.
const RADII = [3.02, 2.99, 2.66, 2.34, 2.17, 2.39, 2.49, 2.29,
  2.14, 2.34, 2.76, 2.95, 2.70, 2.17, 2.04, 2.62];
const subdivisions = 5;
export const POND_SHORELINE = Array.from({ length: RADII.length * subdivisions }, (_, i) => {
  const knot = Math.floor(i / subdivisions), t = (i % subdivisions) / subdivisions;
  const at = (offset: number) => RADII[(knot + offset + RADII.length) % RADII.length];
  const a = at(-1), b = at(0), c = at(1), d = at(2);
  const r = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const angle = TURN * i / (RADII.length * subdivisions);
  return { x: r * Math.cos(angle), z: r * Math.sin(angle) };
});

export function pondFootprint(pond: PondPlacement) {
  const corners = POND_SHORELINE.map(p => ({ x: pond.x + p.x * pond.scale, z: pond.z + p.z * pond.scale }));
  return { x: pond.x, z: pond.z, corners,
    minX: Math.min(...corners.map(p => p.x)), maxX: Math.max(...corners.map(p => p.x)),
    minZ: Math.min(...corners.map(p => p.z)), maxZ: Math.max(...corners.map(p => p.z)) };
}

export type PondFootprint = ReturnType<typeof pondFootprint>;

export function insidePond(pond: PondFootprint, x: number, z: number, margin = 0) {
  if (x < pond.minX - margin || x > pond.maxX + margin || z < pond.minZ - margin || z > pond.maxZ + margin) return false;
  // Every sector has the same angle, so a navigation probe needs one edge test.
  const n = pond.corners.length;
  const angle = Math.atan2(z - pond.z, x - pond.x);
  const index = Math.floor((angle < 0 ? angle + TURN : angle) * n / TURN) % n;
  const a = pond.corners[index], b = pond.corners[(index + 1) % n];
  const dx = b.x - a.x, dz = b.z - a.z;
  return dx * (z - a.z) - dz * (x - a.x) >= (margin ? -margin * Math.hypot(dx, dz) : 0);
}
