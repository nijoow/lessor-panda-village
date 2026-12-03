import { checkCollision } from "./collision";

export interface Point {
  x: number;
  z: number;
}

interface Node {
  x: number;
  z: number;
  g: number; // Cost from start
  h: number; // Heuristic cost to end
  f: number; // Total cost (g + h)
  parent: Node | null;
}

const FINE_GRID = 0.5;
const COARSE_GRID = 1;
const LONG_WALK_DISTANCE = 18;
const LONG_WALK_GOAL_WEIGHT = 1.8;
const CORNER_CLEARANCE = 0.12;
const COARSE_ITERATIONS = 1200;
const SEGMENT_SAMPLE_DISTANCE = 0.08;
// 확장된 월드(±80)에서 장거리 우회 경로도 찾을 수 있는 상한
const MAX_ITERATIONS = 6000;

const NEIGHBORS = [
  [0, 1], [0, -1], [1, 0], [-1, 0],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

// Both costs are in world units. Octile distance is the exact open-ground
// distance on an eight-direction grid and keeps a long bridge detour in budget.
const estimate = (x: number, z: number, end: Point) => {
  const dx = Math.abs(end.x - x);
  const dz = Math.abs(end.z - z);
  return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
};

const nodeKey = (x: number, z: number) => `${x},${z}`;

/**
 * 두 점 사이에 장애물이 있는지 확인 (경로 단순화용)
 */
export type CollisionCheck = (x: number, z: number, y?: number) => boolean;

export const isPathClear = (
  start: Point,
  end: Point,
  isBlocked: CollisionCheck = checkCollision,
  clearance = 0,
): boolean => {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const distance = Math.hypot(dx, dz);
  if (!distance) return true;
  const steps = Math.ceil(distance / SEGMENT_SAMPLE_DISTANCE);
  const sideX = -dz * clearance / distance;
  const sideZ = dx * clearance / distance;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = start.x + dx * t;
    const z = start.z + dz * t;
    if (isBlocked(x, z, 0)) return false;
    if (clearance && (i % 3 === 0 || i === steps) && (
      isBlocked(x + sideX, z + sideZ, 0) || isBlocked(x - sideX, z - sideZ, 0)
    )) return false;
  }
  return true;
};

/**
 * A* 길찾기 알고리즘.
 * 경로를 찾지 못하면 빈 배열을 반환합니다 (호출 측에서 이동하지 않음).
 */
export const findPath = (
  start: Point,
  end: Point,
  isBlocked: CollisionCheck = checkCollision,
): Point[] => {
  // 목표지점이 충돌 구역이면 이동 불가
  if (isBlocked(end.x, end.z, 0)) {
    return [];
  }

  // 직선 경로가 뚫려 있으면 바로 반환
  if (isPathClear(start, end, isBlocked, CORNER_CLEARANCE)) {
    return [end];
  }

  const longWalk = Math.hypot(end.x - start.x, end.z - start.z) >= LONG_WALK_DISTANCE;
  let budget = MAX_ITERATIONS;
  if (longWalk) {
    // Long walks cross open terrain first. Retain the fine grid for narrow passages.
    const coarse = searchGrid(start, end, isBlocked, COARSE_GRID, COARSE_ITERATIONS, LONG_WALK_GOAL_WEIGHT);
    if (coarse.path.length) return coarse.path;
    budget -= coarse.iterations;
  }
  const fine = searchGrid(start, end, isBlocked, FINE_GRID, budget, longWalk ? LONG_WALK_GOAL_WEIGHT : 1);
  if (fine.path.length) return fine.path;
  // A custom corridor can fit the segment itself yet contain no grid centres.
  return isPathClear(start, end, isBlocked) ? [end] : [];
};

function searchGrid(
  start: Point, end: Point, isBlocked: CollisionCheck,
  spacing: number, budget: number, goalWeight: number,
) {
  const clearance = spacing === COARSE_GRID ? CORNER_CLEARANCE : 0;
  const canTravel = (a: Point, b: Point) => isPathClear(a, b, isBlocked, clearance);
  const openSet: Node[] = [];
  const openMap = new Map<string, Node>();
  const closedSet = new Set<string>();
  const origin: Node = { ...start, g: 0, h: 0, f: 0, parent: null };

  // Snapping directly to a rounded grid cell could cross a rail or put the
  // first waypoint inside a wall. Seed only reachable corners of this cell.
  const xs = new Set([Math.floor(start.x / spacing), Math.ceil(start.x / spacing)]);
  const zs = new Set([Math.floor(start.z / spacing), Math.ceil(start.z / spacing)]);
  for (const column of xs) {
    for (const row of zs) {
      const x = column * spacing, z = row * spacing;
      if (isBlocked(x, z, 0) || !canTravel(start, { x, z })) continue;
      const g = Math.hypot(x - start.x, z - start.z);
      const h = estimate(x, z, end);
      const node = { x, z, g, h, f: g + goalWeight * h, parent: g === 0 ? null : origin };
      openSet.push(node);
      openMap.set(nodeKey(x, z), node);
    }
  }

  let iterations = 0;
  while (openSet.length > 0 && iterations < budget) {
    iterations++;
    let currentIndex = 0;
    for (let i = 1; i < openSet.length; i++) {
      const a = openSet[i], b = openSet[currentIndex];
      if (a.f < b.f || (a.f === b.f && a.h < b.h)) currentIndex = i;
    }

    const current = openSet[currentIndex];
    if (Math.hypot(current.x - end.x, current.z - end.z) < spacing &&
        canTravel(current, end)) {
      const path: Point[] = [end];
      let point: Node | null = current;
      while (point) {
        path.push({ x: point.x, z: point.z });
        point = point.parent;
      }
      return { path: simplifyPath(path.reverse(), canTravel), iterations };
    }

    openSet.splice(currentIndex, 1);
    openMap.delete(nodeKey(current.x, current.z));
    closedSet.add(nodeKey(current.x, current.z));

    // 상하좌우 및 대각선 이웃 확인 (8방향)
    for (const [dx, dz] of NEIGHBORS) {
      const nx = current.x + dx * spacing;
      const nz = current.z + dz * spacing;
      const key = nodeKey(nx, nz);

      if (closedSet.has(key)) continue;
      const gScore = current.g + spacing * (dx !== 0 && dz !== 0 ? Math.SQRT2 : 1);
      const neighborNode = openMap.get(key);
      if (neighborNode && gScore >= neighborNode.g) continue;
      if (isBlocked(nx, nz, 0)) {
        closedSet.add(key);
        continue;
      }
      if (!canTravel(current, { x: nx, z: nz })) continue;

      if (!neighborNode) {
        const newNode: Node = {
          x: nx,
          z: nz,
          g: gScore,
          h: estimate(nx, nz, end),
          f: 0,
          parent: current,
        };
        newNode.f = newNode.g + goalWeight * newNode.h;
        openSet.push(newNode);
        openMap.set(key, newNode);
      } else {
        neighborNode.g = gScore;
        neighborNode.f = neighborNode.g + goalWeight * neighborNode.h;
        neighborNode.parent = current;
      }
    }
  }

  return { path: [], iterations };
}

/**
 * 경로 단순화 (String Pulling)
 * 직선으로 갈 수 있는 중간 노드들을 제거하여 부드럽게 만듦
 */
const simplifyPath = (path: Point[], canTravel: (a: Point, b: Point) => boolean): Point[] => {
  if (path.length <= 2) return path;

  const simplified = [path[0]];
  let base = 0;
  while (base < path.length - 1) {
    // The adjacent node is already a tested edge. Probe longer shortcuts in
    // logarithmic steps, retaining a visible endpoint on every successful probe.
    let clear = base + 1;
    let limit = path.length - 1;
    while (clear < limit) {
      const candidate = Math.ceil((clear + limit) / 2);
      if (canTravel(path[base], path[candidate])) clear = candidate;
      else limit = candidate - 1;
    }
    simplified.push(path[clear]);
    base = clear;
  }
  return simplified;
};
