import * as THREE from "three";
import { mergeBufferGeometries } from "three-stdlib";
import { getNicknameColor } from "@/utils/color";

type Point = [number, number, number];
type Tint = THREE.ColorRepresentation;

function paintedParts() {
  const parts: THREE.BufferGeometry[] = [];
  function add(geometry: THREE.BufferGeometry, tint: Tint, position: Point, tilt = 0) {
    const rgb = new THREE.Color(tint);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(geometry.rotateZ(tilt).translate(...position));
  }
  function board(size: Point, position: Point, tint: Tint, pitch = 0) {
    add(new THREE.BoxGeometry(...size).rotateX(pitch), tint, position);
  }
  function stud(x: number, y: number, z: number, radius: number, tint: Tint) {
    add(new THREE.CylinderGeometry(radius * 0.8, radius, 0.016, 8).rotateX(Math.PI / 2), tint, [x, y, z]);
  }
  function finish() {
    const merged = mergeBufferGeometries(parts, false)!;
    for (const part of parts) part.dispose();
    return merged;
  }
  return { add, board, stud, finish };
}

export const BOARD_LAMP: Point = [1.03, 1.96, 0.245];

export function buildNoticeBoard() {
  const { add, board, stud, finish } = paintedParts();
  const timber = "#906841", endGrain = "#ae8657", trim = "#664831";
  for (const x of [-1.045, 1.045]) {
    board([0.21, 2.26, 0.225], [x, 1.13, 0], timber);
    add(new THREE.CylinderGeometry(0.166, 0.194, 0.19, 7), "#948e75", [x, 0.095, 0]);
    for (const y of [0.72, 2.04]) stud(x, y, 0.13, 0.032, trim);
  }

  // The boards sit in a shallow rebate behind the front rails.
  const boards = ["#b99268", "#c19b71", "#c5a079", "#bc956e"];
  for (let i = 0; i < 7; i++) {
    board([0.277, 1.23, 0.105], [(i - 3) * 0.28, 1.375, 0], boards[i % boards.length]);
  }
  board([2.25, 0.13, 0.19], [0, 0.72, 0], endGrain);
  board([2.36, 0.066, 0.30], [0, 0.78, 0.025], timber);
  board([2.26, 0.18, 0.22], [0, 2.04, 0], trim);
  // Hang the nameplate at the eave so a high game camera can still see its face.
  for (const x of [-0.32, 0.32]) board([0.052, 0.15, 0.080], [x, 2.15, 0.418], trim);
  board([0.91, 0.215, 0.058], [0, 2.095, 0.458], "#e5cc9c");

  // Rafter planks support two lapped courses of weathered blue shingles.
  const slates = ["#607c82", "#678389", "#54727d", "#718887"];
  for (const side of [-1, 1]) {
    const pitch = side * 0.43;
    board([2.58, 0.09, 0.53], [0, 2.25, side * 0.213], timber, pitch);
    for (let course = 0; course < 2; course++) {
      const count = 8 + course;
      const step = 2.62 / count;
      const z = 0.338 - course * 0.222;
      for (let i = 0; i < count; i++) {
        board([step - 0.005, 0.042, 0.297], [(i + 0.5) * step - 1.31,
          2.41 - z * Math.tan(0.43) + course * 0.016, side * z], slates[(i * 3 + course) % 4], pitch);
      }
    }
  }
  board([2.69, 0.096, 0.13], [0, 2.439, 0], "#506a72");

  // A permanent tiled wildflower illustration marks the board even when no one has written.
  board([0.48, 0.78, 0.038], [-0.735, 1.41, 0.071], trim);
  board([0.422, 0.722, 0.014], [-0.735, 1.41, 0.096], "#eee1b9");
  add(new THREE.BoxGeometry(0.022, 0.40, 0.008), "#66805a", [-0.735, 1.37, 0.108], -0.16);
  function petal(x: number, y: number, long: number, wide: number, angle: number, color: string) {
    const leaf = new THREE.CircleGeometry(1, 10).scale(wide, long, 1);
    add(leaf, color, [x, y, 0.115], angle);
  }
  petal(-0.796, 1.34, 0.080, 0.025, 0.95, "#66805a");
  petal(-0.688, 1.41, 0.072, 0.024, -0.88, "#829565");
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    petal(-0.705 - 0.052 * Math.sin(a), 1.56 + 0.052 * Math.cos(a), 0.056, 0.035, a, "#bf7358");
  }
  stud(-0.705, 1.56, 0.123, 0.030, "#d9ae56");
  board([0.16, 0.014, 0.008], [-0.735, 1.137, 0.108], "#ac956e");

  // The lamp is suspended from the right-hand post, clear of the board title.
  const [x, y, z] = BOARD_LAMP;
  board([0.064, 0.055, 0.24], [x, y + 0.166, z - 0.08], trim);
  board([0.195, 0.038, 0.18], [x, y + 0.133, z], "#545946");
  board([0.17, 0.034, 0.147], [x, y - 0.135, z], "#545946");
  for (const edge of [-1, 1]) {
    board([0.016, 0.26, 0.014], [x + edge * 0.069, y, z + 0.064], "#655c46");
  }
  return finish();
}

export function buildPinnedNotes(colorKeys: readonly string[]) {
  if (!colorKeys.length) return null;
  const cards: THREE.BufferGeometry[] = [];
  colorKeys.forEach((key, i) => {
    const paper = paintedParts();
    const ink = new THREE.Color(getNicknameColor(key)).lerp(new THREE.Color("#967659"), 0.33);
    paper.board([0.306, 0.272, 0.014], [0, 0, 0], i % 3 === 1 ? "#f7e9c8" : "#f6edd5");
    paper.board([0.067, 0.074, 0.006], [0.092, 0.070, 0.01], ink);
    paper.board([0.17, 0.013, 0.006], [-0.029, -0.043, 0.01], "#ae9d81");
    paper.board([0.112, 0.011, 0.006], [-0.058, -0.081, 0.01], "#c1b195");
    paper.stud(-0.045, 0.116, 0.017, 0.020, "#99733c");
    const note = paper.finish();
    const tilt = (((i * 37) % 11) - 5) * 0.014;
    note.rotateZ(tilt).translate(-0.31 + (i % 4) * 0.353, 1.76 - Math.floor(i / 4) * 0.35, 0.064);
    // Preserve the ink and paper colours when collecting whole cards.
    cards.push(note);
  });
  const notes = mergeBufferGeometries(cards, false)!;
  for (const card of cards) card.dispose();
  return notes;
}
