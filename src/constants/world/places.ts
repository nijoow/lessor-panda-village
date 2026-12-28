import { WORLD_BOUNDS } from "./bounds";
import { WORKSHOP_ROOM, WORKSHOP_YARD, nearbyWorkshopProp, type WorkshopProp } from "./workshop";

import { MARSH_BOUNDS, MARSH_QUAY, VILLAGE_QUAY } from "./marsh";

export const PLACE_BOUNDS = {
  village: WORLD_BOUNDS,
  marsh: MARSH_BOUNDS,
  workshop: {
    minX: -WORKSHOP_ROOM.width / 2, maxX: WORKSHOP_ROOM.width / 2,
    minZ: -WORKSHOP_ROOM.depth / 2, maxZ: WORKSHOP_ROOM.depth / 2,
  },
};
export type PlaceId = keyof typeof PLACE_BOUNDS;
export function isPlaceId(value: unknown): value is PlaceId {
  return typeof value === "string" && Object.hasOwn(PLACE_BOUNDS, value);
}

export const PASSAGES = {
  sail: { label: "반딧불 습지로 출항", from: "village", door: VILLAGE_QUAY, to: "marsh", arrival: MARSH_QUAY },
  sailBack: { label: "마을 나루로 돌아가기", from: "marsh", door: MARSH_QUAY, to: "village", arrival: VILLAGE_QUAY },
  enter: { label: "작업실 문 열기", from: "village", door: WORKSHOP_YARD, to: "workshop", arrival: WORKSHOP_ROOM.arrival },
  exit: { label: "마당으로 나가기", from: "workshop", door: WORKSHOP_ROOM.door, to: "village", arrival: WORKSHOP_YARD },
} as const;
export type PassageId = keyof typeof PASSAGES;
export type PlaceTarget = WorkshopProp | PassageId;
const passages = Object.entries(PASSAGES) as [PassageId, typeof PASSAGES[PassageId]][];

export function isPassage(target: PlaceTarget): target is PassageId {
  return Object.hasOwn(PASSAGES, target);
}

export function nearbyPlaceTarget(place: PlaceId, x: number, z: number): PlaceTarget | null {
  for (const [id, { from, door }] of passages) {
    if (from === place && Math.hypot(door.x - x, door.z - z) <= 1.8) return id;
  }
  return place === "workshop" ? nearbyWorkshopProp(x, z) : null;
}
