import type { BenchPlacement } from "./types";

/** Bench geometry, collision and seating share this physical specification. */
export const BENCH_SPEC = {
  width: 2.2,
  depth: 0.8,
  seatOffset: 0.55,
  seatTop: 0.5,
  groupY: 0.04,
  standOffset: 0.9,
  interactionRange: 2.2,
} as const;

// The resident and visitor have different seated paw heights but share one seat top.
export const RIVER_BENCH_SPEC = {
  width: 4.5, seatTop: 0.62, frontOffset: 0.47,
  seats: {
    repa: { slot: -1.44, footrestTop: 0.402 },
    visitor: { slot: 1.44, footrestTop: 0.252 },
  },
  footrestZ: 0.82, footrestWidth: 1.18, footrestDepth: 0.24,
} as const;

export function benchSeatPosition(bench: BenchPlacement, slot: number, front = 0) {
  const cos = Math.cos(bench.rotation), sin = Math.sin(bench.rotation);
  return {
    x: bench.x + slot * cos + front * sin,
    z: bench.z - slot * sin + front * cos,
    ry: bench.rotation,
  };
}
