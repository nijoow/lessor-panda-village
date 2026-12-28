import type { StonePathSpec, ZoneLayout } from "./types";
import { LEAF_CLEARING, STONE_BEACH } from "./riverWalk";

export const WIND_SUMMIT = { x: -58, z: 17 };
export const WIND_HILL = { ...WIND_SUMMIT, radiusX: 12, radiusZ: 10, height: 3.8 };
const { x: cx, z: cz, radiusX, radiusZ, height } = WIND_HILL;

// The ground mesh uses this same metre grid, split along the NE–SW diagonal.
function vertexHeight(x: number, z: number) {
  const radial = Math.max(0, 1 - ((x - cx) / radiusX) ** 2 - ((z - cz) / radiusZ) ** 2);
  return height * radial * radial;
}

export function windHillHeight(x: number, z: number) {
  if (Math.abs(x - cx) >= radiusX || Math.abs(z - cz) >= radiusZ) return 0;
  const left = Math.floor(x), top = Math.floor(z);
  const u = x - left, v = z - top;
  const ne = vertexHeight(left + 1, top), sw = vertexHeight(left, top + 1);
  if (u + v <= 1) return vertexHeight(left, top) * (1 - u - v) + ne * u + sw * v;
  return vertexHeight(left + 1, top + 1) * (u + v - 1) + ne * (1 - v) + sw * (1 - u);
}

export const WEST_JUNCTION = { x: -43, z: 27 };
export const WIND_ASCENT = [LEAF_CLEARING, { x: -68, z: 29 }, { x: -64, z: 22 }, WIND_SUMMIT];
export const WIND_DESCENT = [WIND_SUMMIT, { x: -50, z: 22.8 }, WEST_JUNCTION];
export const BEACH_TURN = [{ x: -28, z: 28 }, { x: -27.3, z: 32 }, STONE_BEACH];

function paving(points: { x: number; z: number }[]): StonePathSpec[] {
  return points.slice(1).map((b, i) => ({
    start: [points[i].x, points[i].z], end: [b.x, b.z], width: 1.45, density: 0.95,
  }));
}

export const WIND_PASS: ZoneLayout = {
  id: "bamboo-wind-pass", name: "대숲 바람길 고개",
  bounds: { minX: cx - 6, maxX: cx + 6, minZ: cz - 5, maxZ: cz + 5 },
  stonePaths: [...paving(WIND_ASCENT), ...paving(WIND_DESCENT), ...paving(BEACH_TURN)],
};
