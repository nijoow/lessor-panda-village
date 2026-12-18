/**
 * 월드 구성의 단일 소스(Single Source of Truth).
 *
 * 존 파일들을 ZONES로 등록하면 비주얼 배치 배열과 충돌 판정 데이터가
 * 모두 여기서 자동 집계됩니다. 새 존 추가 = 존 파일 작성 + ZONES 등록.
 */
import {
  BenchPlacement,
  CollisionBox,
  CollisionCircle,
  FenceLayout,
  HouseFootprint,
  ZoneLayout,
} from "./types";
import { BENCH_SPEC, RIVER_BENCH_SPEC, benchSeatPosition } from "./objects";
import { VILLAGE } from "./village";
import { SOUTH_FIELD } from "./southField";
import { BAMBOO_GROVE } from "./bambooGrove";
import { RIVERSIDE } from "./riverside";
import { WIND_PASS, windHillHeight } from "./windPass";
import { WILLOW_BEND } from "./riverWalk";
import { riverStrips, inWater, bridgeSurfaceHeight } from "./riverbanks";
import { pondFootprint } from "./pond";
import { WILDS } from "./wilds";

export * from "./types";
export * from "./bounds";
export { VILLAGE, SOUTH_FIELD, BAMBOO_GROVE, RIVERSIDE, WILDS };

export const ZONES: ZoneLayout[] = [
  VILLAGE,
  SOUTH_FIELD,
  BAMBOO_GROVE,
  RIVERSIDE,
  WILLOW_BEND,
  WILDS,
  WIND_PASS,
];

/** 현재 좌표가 속한 존 (bounds 있는 존만 대상, 없으면 null) */
export const zoneAt = (x: number, z: number): ZoneLayout | null => {
  for (const zone of ZONES) {
    const b = zone.bounds;
    if (!b) continue;
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return zone;
  }
  return null;
};

// ---------- 비주얼 배치 집계 (Environment/World/Ground/Player에서 사용) ----------
export const RIVERS = ZONES.flatMap((z) => z.rivers ?? []);

export const RIVER_STRIPS = RIVERS.flatMap(riverStrips);
// Pathfinding probes water thousands of times per click. Only test the
// strips crossing this world-space row, including shared edges.
const stripRows = new Map<number, typeof RIVER_STRIPS>();
for (const strip of RIVER_STRIPS) {
  for (let row = Math.floor(strip.minZ / 4); row <= Math.floor(strip.maxZ / 4); row++) {
    const existing = stripRows.get(row);
    if (existing) existing.push(strip);
    else stripRows.set(row, [strip]);
  }
}
export const isRiverWater = (x: number, z: number) =>
  stripRows.get(Math.floor(z / 4))?.some(strip => inWater(strip, x, z)) ?? false;
export const TREES = ZONES.flatMap(z => z.trees ?? []).filter(t =>
  ![[0, 0], [t.radius, 0], [-t.radius, 0], [0, t.radius], [0, -t.radius]]
    .some(([dx, dz]) => isRiverWater(t.x + dx, t.z + dz)));
export const ROCKS = ZONES.flatMap((z) => z.rocks ?? []);
export const LANTERNS = ZONES.flatMap((z) => z.lanterns ?? []);
export const BENCHES = ZONES.flatMap((z) => z.benches ?? []);
export const FLOWERS = ZONES.flatMap((z) => z.flowers ?? []);
export const PONDS = ZONES.flatMap((z) => z.ponds ?? []);
export const LANDMARK_TREES = ZONES.flatMap((z) => z.landmarkTrees ?? []);
export const HOUSES = ZONES.flatMap((z) => z.houses ?? []);
export const NOTICE_BOARDS = ZONES.flatMap((z) => z.noticeBoards ?? []);
export const FENCES = ZONES.flatMap((z) => z.fences ?? []);
export const SIGNS = ZONES.flatMap((z) => z.signs ?? []);
export const BAMBOO = ZONES.flatMap((z) => z.bamboo ?? []);
export const BRIDGES = ZONES.flatMap((z) => z.bridges ?? []);
/** Surface beneath a walking or jumping character, in world coordinates. */
export const walkSurfaceHeight = (x: number, z: number) =>
  BRIDGES.reduce((height, bridge) => Math.max(height, bridgeSurfaceHeight(bridge, x, z)), windHillHeight(x, z));
export const GRASS_PATCHES = ZONES.flatMap((z) => z.grassPatches ?? []);
export const DIRT_PATCHES = ZONES.flatMap((z) => z.dirtPatches ?? []);
export const STONE_PATHS = ZONES.flatMap((z) => z.stonePaths ?? []);

// ---------- 충돌 판정용 파생 데이터 (collision.ts에서 사용) ----------
function benchBoxes(bench: BenchPlacement) {
  const rotated = Math.abs(Math.abs(bench.rotation) - Math.PI / 2) < 0.01;
  const box = (x: number, z: number, width: number, depth: number, maxY: number) => {
    const halfX = (rotated ? depth : width) / 2;
    const halfZ = (rotated ? width : depth) / 2;
    return { minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ, maxY };
  };
  const width = bench.sharedWithRepa ? RIVER_BENCH_SPEC.width : BENCH_SPEC.width;
  const shapes = [box(bench.x, bench.z, width, BENCH_SPEC.depth, 0.8)];
  if (bench.sharedWithRepa) {
    for (const { slot, footrestTop } of Object.values(RIVER_BENCH_SPEC.seats)) {
      const p = benchSeatPosition(bench, slot, RIVER_BENCH_SPEC.footrestZ);
      shapes.push(box(p.x, p.z, RIVER_BENCH_SPEC.footrestWidth, RIVER_BENCH_SPEC.footrestDepth, footrestTop));
    }
  }
  return shapes;
}

/** 울타리 한 측면의 충돌 스팬. axis는 울타리가 가로막는 좌표축. */
export interface FenceSegment {
  axis: "x" | "z";
  at: number;
  from: number;
  to: number;
}

// 세그먼트 중심(간격 2) ± 기둥 오프셋 1.0 + 여유 0.5 = min-1.5 ~ max+1.5
const fenceSegments = (f: FenceLayout): FenceSegment[] => {
  const span = (line: number[]) =>
    line.length
      ? { from: Math.min(...line) - 1.5, to: Math.max(...line) + 1.5 }
      : null;
  const sides: Array<[number[], "x" | "z", number]> = [
    [f.lines.south, "z", f.dist],
    [f.lines.north, "z", -f.dist],
    [f.lines.west, "x", -f.dist],
    [f.lines.east, "x", f.dist],
  ];
  return sides.flatMap(([line, axis, at]) => {
    const s = span(line);
    return s ? [{ axis, at, ...s }] : [];
  });
};

// 나무·중앙 고목은 동일하게 "항상 충돌" 원기둥이므로 하나로 합쳐 판정
export const COLLISION_TREES: CollisionCircle[] = [...TREES, ...LANDMARK_TREES];
export const COLLISION_ROCKS: CollisionCircle[] = ROCKS;
// 석등·표지판은 동일한 "항상 충돌" 기둥이므로 하나로 합쳐 판정.
// 대나무는 수확으로 사라질 수 있어 collision.ts에서 인덱스와 함께 별도 처리.
export const COLLISION_LANTERNS: CollisionCircle[] = [...LANTERNS, ...SIGNS];
export const COLLISION_BENCHES = BENCHES.flatMap(benchBoxes);

export const COLLISION_PONDS = PONDS.map(pondFootprint);
export const COLLISION_HOUSES = HOUSES.flatMap<CollisionBox | HouseFootprint>(
  (house) => house.footprints ?? [house.box],
);
export const COLLISION_BOARDS: CollisionBox[] = NOTICE_BOARDS.map((b) => b.box);
export const COLLISION_FENCES: FenceSegment[] = FENCES.flatMap(fenceSegments);
