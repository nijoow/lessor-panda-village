import { RIVER_SURFACE_Y } from "./riverbanks";

// The village quay sits on the east bank upstream of the bridge and petal boat.
export const VILLAGE_QUAY = { x: -29.6, z: 17, ry: Math.PI / 2 };
export const MARSH_ZONE = { id: "marsh", name: "반딧불 습지" };
export const MARSH_QUAY = { x: -2.2, z: 6, ry: Math.PI / 2 };

export const FERRY_MOORINGS = {
  village: { x: VILLAGE_QUAY.x - 3, z: VILLAGE_QUAY.z, waterY: RIVER_SURFACE_Y },
  marsh: { x: MARSH_QUAY.x - 1.7, z: MARSH_QUAY.z, waterY: -0.44 },
};

// Sections meet edge to edge. Their rectangles drive both the planks and navigation.
export const MARSH_DECKS = [
  { x: 0, z: 6, width: 6, depth: 3 },
  { x: 0, z: 1, width: 2.4, depth: 7 },
  { x: 3.5, z: -3.7, width: 9.4, depth: 2.4 },
  { x: 7, z: -8, width: 2.4, depth: 6.2 },
  { x: 7, z: -13.1, width: 5.6, depth: 4 },
];
export const MARSH_BOUNDS = {
  minX: Math.min(...MARSH_DECKS.map(d => d.x - d.width / 2)),
  maxX: Math.max(...MARSH_DECKS.map(d => d.x + d.width / 2)),
  minZ: Math.min(...MARSH_DECKS.map(d => d.z - d.depth / 2)),
  maxZ: Math.max(...MARSH_DECKS.map(d => d.z + d.depth / 2)),
};

const onDeck = (x: number, z: number) => MARSH_DECKS.some(d =>
  Math.abs(x - d.x) <= d.width / 2 + 1e-6 && Math.abs(z - d.z) <= d.depth / 2 + 1e-6);

export function marshCollision(x: number, z: number) {
  const r = 0.28;
  return !(onDeck(x - r, z - r) && onDeck(x + r, z - r) &&
    onDeck(x - r, z + r) && onDeck(x + r, z + r));
}

// Piles and lanterns stand in the water alongside the walkway.
export const MARSH_LAMPS = [[-3.2, 4.4], [1.5, 2.2], [-1.5, -2.7], [3.7, -5.2],
  [8.5, -6], [5.5, -10.6], [4, -14.9], [10.1, -12.2]] as const;
export const REED_BEDS = [[-6, 3], [4, 1], [-3, -5], [2.2, -7.5], [10.4, -8],
  [2.5, -13], [12, -15], [7, -18], [-5, 10], [9, 5], [-7, -9]] as const;

export const MARSH_ISLETS = [
  { x: -9, z: -8, width: 7, depth: 4 }, { x: 15, z: -3, width: 5, depth: 8 },
  { x: 0, z: -23, width: 12, depth: 5 }, { x: 18, z: -22, width: 8, depth: 6 },
  { x: -15, z: 10, width: 6, depth: 7 }, { x: 12, z: 14, width: 8, depth: 4 },
];
export const MARSH_CAMERA_OFFSET = [-8, 8.4, 13] as const;
