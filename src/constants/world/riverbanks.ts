import type { BridgePlacement, RiverSpec } from "./types";

export const RIVER_SURFACE_Y = 0.13;

export interface BankPoint { x: number; z: number }

export function riverSections(river: RiverSpec) {
  // Interpolate the authored bends for the water mesh, collision and minimap.
  // Each knot is preserved, including the crossing at the bridge.
  const samples: { x: number; z: number; half: number }[] = [];
  const curve = (a: number, b: number, c: number, d: number, t: number) =>
    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  river.points.forEach(([x, z], i, points) => {
    const c = points[i + 1];
    const half = (river.widths?.[i] ?? river.width) / 2;
    samples.push({ x, z, half });
    if (!c) return;
    const a = points[Math.max(0, i - 1)], d = points[Math.min(i + 2, points.length - 1)];
    const nextHalf = (river.widths?.[i + 1] ?? river.width) / 2;
    for (const t of [1 / 3, 2 / 3]) {
      samples.push({ x: curve(a[0], x, c[0], d[0], t), z: curve(a[1], z, c[1], d[1], t),
        half: half + (nextHalf - half) * t });
    }
  });
  return samples.map(({ x, z, half }, i) => {
    const before = samples[Math.max(0, i - 1)], after = samples[Math.min(samples.length - 1, i + 1)];
    const length = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    const nx = -(after.z - before.z) / length, nz = (after.x - before.x) / length;
    const at = (offset: number) => ({ x: x + nx * offset, z: z + nz * offset });
    return { left: at(-half), right: at(half), x, z, nx, nz, half };
  });
}

export function riverStrips(river: RiverSpec) {
  const sections = riverSections(river);
  return sections.slice(1).map((b, i) => {
    const a = sections[i];
    const corners = [a.left, b.left, b.right, a.right];
    return { corners, minX: Math.min(...corners.map(p => p.x)), maxX: Math.max(...corners.map(p => p.x)),
      minZ: Math.min(...corners.map(p => p.z)), maxZ: Math.max(...corners.map(p => p.z)) };
  });
}

export function inWater(strip: ReturnType<typeof riverStrips>[number], x: number, z: number) {
  if (x < strip.minX || x > strip.maxX || z < strip.minZ || z > strip.maxZ) return false;
  let positive = false, negative = false;
  for (let i = 0; i < 4; i++) {
    const a = strip.corners[i], b = strip.corners[(i + 1) % 4];
    const cross = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    positive ||= cross > 0.00001;
    negative ||= cross < -0.00001;
  }
  return !(positive && negative);
}

function bridgeCoordinates(b: BridgePlacement, x: number, z: number) {
  const dx = x - b.x, dz = z - b.z;
  const cos = Math.cos(b.rotation), sin = Math.sin(b.rotation);
  return { along: dx * cos - dz * sin, across: dx * sin + dz * cos };
}

export function bridgeDeckHeight(length: number, along: number) {
  const t = 2 * along / length;
  return 0.58 * Math.max(0, 1 - t * t);
}

/** The outer posts reserve 0.15 m of deck on each side. */
export function onBridge(b: BridgePlacement, x: number, z: number) {
  const { along, across } = bridgeCoordinates(b, x, z);
  return Math.abs(along) <= b.length / 2 && Math.abs(across) <= b.width / 2 - 0.15;
}

export function bridgeSurfaceHeight(b: BridgePlacement, x: number, z: number) {
  if (Math.abs(x - b.x) + Math.abs(z - b.z) > b.length + b.width) return 0;
  const { along, across } = bridgeCoordinates(b, x, z);
  return Math.abs(across) <= b.width / 2 ? bridgeDeckHeight(b.length, along) : 0;
}

export function hitsBridgeRail(b: BridgePlacement, x: number, z: number) {
  if (Math.abs(x - b.x) + Math.abs(z - b.z) > b.length + b.width) return false;
  const { along, across } = bridgeCoordinates(b, x, z);
  return Math.abs(along) <= b.length * 0.45 + 0.09 &&
    Math.abs(Math.abs(across) - (b.width / 2 - 0.06)) <= 0.16;
}
