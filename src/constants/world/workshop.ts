import { placePandaHouse } from "./house";

export const WORKSHOP_HOUSE = {
  ...placePandaHouse(-43.6, 37.5, 4, 3 * Math.PI / 4),
  roof: "terracotta" as const,
};

// Local +Z is the front of the house. Land beyond the wall footprint.
const front = WORKSHOP_HOUSE.scale * 1.12;
export const WORKSHOP_YARD = {
  x: WORKSHOP_HOUSE.position[0] + Math.sin(WORKSHOP_HOUSE.rotation!) * front,
  z: WORKSHOP_HOUSE.position[2] + Math.cos(WORKSHOP_HOUSE.rotation!) * front,
  ry: WORKSHOP_HOUSE.rotation!,
};
export const PORCH_LAMP = [0.36, -0.06, 0.87] as const;
export const WORKSHOP_ROOM = {
  width: 10, depth: 8,
  door: { x: 3.3, z: -3.8 },
  arrival: { x: 3.3, z: -2.6, ry: 0 },
};
export const WORKSHOP_PROPS = {
  petals: { x: -2.8, z: -3.45, width: 2.5, depth: 0.75, label: "창턱 살펴보기", text: "창턱에 눌러 말린 꽃잎이 놓여 있어. 종이처럼 얇아진 잎맥 사이로 햇빛이 비쳐." },
  boat: { x: -3.3, z: 0, width: 2.1, depth: 1.35, label: "책상 살펴보기", text: "종이배 한쪽 귀퉁이가 아직 젖어 있어. 책상 위에도 작은 물자국이 남았어." },
  sketch: { x: 1.3, z: 1.35, width: 1.1, depth: 1.1, label: "의자 밑 살펴보기", text: "레미가 처음 그린 배 접기 순서도야. 첫 장부터 화살표가 삐뚤어. 종이를 펴서 가방에 넣었어." },
} as const;
export type WorkshopProp = keyof typeof WORKSHOP_PROPS;
const props = Object.entries(WORKSHOP_PROPS) as [WorkshopProp, typeof WORKSHOP_PROPS[WorkshopProp]][];

export function workshopCollision(x: number, z: number) {
  const clearance = 0.32;
  return Math.abs(x) > WORKSHOP_ROOM.width / 2 - clearance ||
    Math.abs(z) > WORKSHOP_ROOM.depth / 2 - clearance ||
    props.some(([, p]) => Math.abs(x - p.x) < p.width / 2 + clearance &&
      Math.abs(z - p.z) < p.depth / 2 + clearance);
}

export function nearbyWorkshopProp(x: number, z: number): WorkshopProp | null {
  let nearest: WorkshopProp | null = null;
  let range = 2;
  for (const [id, p] of props) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < range) { nearest = id; range = d; }
  }
  return nearest;
}
