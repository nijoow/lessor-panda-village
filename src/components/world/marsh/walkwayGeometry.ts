import * as T from "three";
import { MARSH_DECKS } from "@/constants/world/marsh";
import { Model, board, surface, type Point } from "./model";

export function buildWalkway() {
  const wood = new Model();
  const cedar = ["#ba9073", "#c09773", "#ae896d", "#c09a7b", "#b28d70"];
  for (const deck of MARSH_DECKS) {
    const alongX = deck.width > deck.depth;
    const length = alongX ? deck.width : deck.depth;
    const span = alongX ? deck.depth : deck.width;
    const place = (part: T.BufferGeometry, tint: string, s: number, y: number, w: number) => {
      if (!alongX) part.rotateY(-Math.PI / 2);
      wood.add(part, tint, deck.x + (alongX ? s : -w), y, deck.z + (alongX ? w : s));
    };
    const count = Math.ceil(length / 0.39),
      pitch = length / count;
    for (let i = 0; i < count; i++) {
      const s = (i + 0.5) * pitch - length / 2;
      place(board(pitch - 0.019, 0.17, span, 0.024), cedar[(i * 7) % cedar.length], s, -0.085, 0);
      if (i % 3 !== 1) {
        const streak = surface(
          [
            [-0.013, 0, 0],
            [0, 0, span * 0.16],
            [0.009, 0, span * 0.31],
            [0.017, 0, span * 0.15],
          ],
          [0, 1, 3, 1, 2, 3],
        );
        place(streak, "#987357", s + 0.075, 0.001, Math.sin(i * 13) * span * 0.22);
      }
      for (const edge of [-1, 1])
        place(new T.CylinderGeometry(0.024, 0.023, 0.012, 6), "#826957", s, 0, edge * (span / 2 - 0.18));
    }
    for (const edge of [-1, 1]) {
      const w = edge * (span / 2 - 0.16);
      place(board(length, 0.18, 0.18), "#83654f", 0, -0.245, w);
      const bays = Math.ceil(length / 2);
      for (let i = 0; i <= bays; i++) {
        const s = (i / bays - 0.5) * (length - 0.44);
        place(new T.CylinderGeometry(0.12, 0.15, 0.85, 8), "#685d50", s, -0.58, w);
        place(new T.CylinderGeometry(0.133, 0.139, 0.12, 8), "#66705a", s, -0.4, w);
      }
    }
  }
  return wood.finish();
}

export function buildBankLantern() {
  const model = new Model();
  const tier = (y: number, height: number, r0: number, r1: number, tint: string, sides = 4) =>
    model.add(new T.CylinderGeometry(r1, r0, height, sides).rotateY(Math.PI / sides), tint, 0, y, 0);
  tier(-0.04, 0.98, 0.16, 0.145, "#8c7963", 8);
  tier(0.56, 0.49, 0.134, 0.13, "#ad8564", 8);
  tier(0.81, 0.14, 0.17, 0.38, "#856550");
  tier(0.91, 0.09, 0.41, 0.41, "#b69169");
  for (const x of [-0.206, 0.206])
    for (const z of [-0.206, 0.206]) {
      model.add(board(0.049, 0.54, 0.049, 0.008), "#71564a", x, 1.205, z);
    }
  for (const sign of [-1, 1]) {
    model.add(new T.BoxGeometry(0.405, 0.027, 0.027), "#9e7652", 0, 1.31, sign * 0.209);
    model.add(new T.BoxGeometry(0.027, 0.027, 0.405), "#9e7652", sign * 0.209, 1.31, 0);
    model.add(new T.BoxGeometry(0.022, 0.51, 0.022), "#a4815b", 0, 1.2, sign * 0.21);
    model.add(new T.BoxGeometry(0.022, 0.51, 0.022), "#a4815b", sign * 0.21, 1.2, 0);
  }
  tier(1.45, 0.08, 0.4, 0.43, "#765947");
  // Each eave dips at its midpoint and sweeps up at the overhanging corners.
  for (let i = 0; i < 4; i++) {
    const profile: Point[] = [
      [-0.405, 1.55, 0.405],
      [0, 1.48, 0.39],
      [0.405, 1.55, 0.405],
      [-0.17, 1.62, 0.17],
      [0, 1.6, 0.17],
      [0.17, 1.62, 0.17],
      [0, 1.83, 0],
    ];
    const roof = surface(profile, [0, 1, 3, 1, 4, 3, 1, 2, 5, 1, 5, 4, 3, 4, 6, 4, 5, 6]);
    model.add(roof.rotateY((i * Math.PI) / 2), i % 2 ? "#586761" : "#63736b");
    model.add(
      surface(
        [
          profile[0],
          profile[1],
          profile[2],
          [-0.405, 1.51, 0.405],
          [0, 1.44, 0.39],
          [0.405, 1.51, 0.405],
        ],
        [0, 3, 1, 3, 4, 1, 1, 4, 2, 4, 5, 2],
      ).rotateY((i * Math.PI) / 2),
      "#a99677",
    );
  }
  tier(1.85, 0.09, 0.08, 0.05, "#bfa173", 8);
  return model.finish();
}
