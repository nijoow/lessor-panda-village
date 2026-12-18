import type { ZoneLayout } from "./types";
import { bambooClump } from "./bambooGrove";
import { RIVER_BENCH_SPEC, benchSeatPosition } from "./objects";

export const RIVER_GATE = { x: -23, z: 29, ry: -Math.PI / 2 };
export const ARRIVAL_VIEWS = {
  landscape: { position: [19, 6.5, -2], fov: 43 },
  portrait: { position: [27, 8.5, -8], fov: 50 },
} satisfies Record<string, { position: [number, number, number]; fov: number }>;

export const RIVER_BENCH = { x: -25, z: 32.7, rotation: Math.PI, sharedWithRepa: true };
export const REPA_BENCH_SEAT = benchSeatPosition(RIVER_BENCH, RIVER_BENCH_SPEC.seats.repa.slot, RIVER_BENCH_SPEC.frontOffset);
export const STONE_BEACH = { x: -30.2, z: 34.8 };
export const LEAF_CLEARING = { x: -65.5, z: 34 };

export const WILLOW_BEND: ZoneLayout = {
  id: "willow-bend", name: "대잎 쉼터",
  bounds: { minX: -75, maxX: -50, minZ: 22, maxZ: 46 },
  stonePaths: [
    { start: [-43, 27], end: [-54, 28], width: 1.8, density: 0.8 },
    { start: [-54, 28], end: [-65.5, 34], width: 1.4, density: 0.75 },
    { start: [-65.5, 34], end: [-55, 39], width: 1.3, density: 0.65 },
    { start: [-55, 39], end: [-41, 30], width: 1.4, density: 0.75 },
  ],
  grassPatches: [
    { x: -66, z: 32, width: 15, depth: 10, cover: "bamboo", color: "#789353", opacity: 0.48 },
    { x: -59, z: 38, width: 12, depth: 7, cover: "bamboo", color: "#8d9d61", opacity: 0.36 },
  ],
  dirtPatches: [{ x: -54, z: 28, radius: 2.4 }, { ...LEAF_CLEARING, radius: 3 }],
  bamboo: [...bambooClump(-65, 30.5, 9, 23), ...bambooClump(-68.8, 36, 7, 26),
    ...bambooClump(-58, 37, 6, 32), ...bambooClump(-60, 27, 8, 34),
    ...bambooClump(-67, 18, 5, 47), ...bambooClump(-57, 11.5, 4, 48)],
  // 책갈피 자리의 회전 시야를 비우고 큰 수관은 진입로와 바깥 숲 가장자리에 둔다.
  trees: [
    { x: -54, z: 23, radius: 0.8, scale: 1.25, variant: "round" },
    { x: -51.5, z: 14, radius: 0.85, scale: 1.3, variant: "round" },
    { x: -80.7, z: 48.3, radius: 0.75, scale: 1.15 },
  ],
  signs: [{ x: -49, z: 26.2, radius: 0.35, rotation: 0.8, label: "대잎 쉼터" }],
  benches: [{ x: -66, z: 37.6, rotation: Math.PI }],
};
