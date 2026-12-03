import type { HouseFootprint, HousePlacement } from "./types";

// Grounded components of panda_house.glb, in the model's coordinates.
// The roof overhang clears the player. The chest and red mailbox stand apart.
const GROUND_FOOTPRINTS = [
  { minX: -0.67, maxX: 0.67, minZ: -0.76, maxZ: 0.86 },
  { minX: -0.95, maxX: -0.69, minZ: 0.13, maxZ: 0.73 },
  { minX: 0.76, maxX: 0.95, minZ: 0.55, maxZ: 0.82 },
];

export function placePandaHouse(x: number, z: number, scale: number, rotation: number): HousePlacement {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const footprints = GROUND_FOOTPRINTS.map((part): HouseFootprint => {
    const localX = (part.minX + part.maxX) * scale / 2;
    const localZ = (part.minZ + part.maxZ) * scale / 2;
    const centerX = x + localX * cos + localZ * sin;
    const centerZ = z - localX * sin + localZ * cos;
    const halfWidth = (part.maxX - part.minX) * scale / 2 + 0.12;
    const halfDepth = (part.maxZ - part.minZ) * scale / 2 + 0.12;
    const extentX = Math.abs(cos) * halfWidth + Math.abs(sin) * halfDepth;
    const extentZ = Math.abs(sin) * halfWidth + Math.abs(cos) * halfDepth;
    return {
      centerX, centerZ, halfWidth, halfDepth, cos, sin,
      minX: centerX - extentX, maxX: centerX + extentX,
      minZ: centerZ - extentZ, maxZ: centerZ + extentZ,
    };
  });
  return {
    position: [x, 0.9 * scale, z], scale, rotation, footprints,
    box: {
      minX: Math.min(...footprints.map((f) => f.minX)),
      maxX: Math.max(...footprints.map((f) => f.maxX)),
      minZ: Math.min(...footprints.map((f) => f.minZ)),
      maxZ: Math.max(...footprints.map((f) => f.maxZ)),
    },
  };
}
