import * as T from "three";
import { Model, board, cord, surface, type Point } from "./model";

const stations = Array.from({ length: 17 }, (_, i) => (i - 8) / 8);
function hullPoint(t: number, level: number, side: number): Point {
  const sheer = 0.37 * t ** 4;
  const width = 0.028 + 0.84 * (1 - Math.abs(t) ** 2.3);
  return [
    side * width * (0.49 + 0.51 * Math.sin(level * 1.46)),
    -0.16 + sheer + 0.61 * level,
    t * (1.89 + 0.24 * level),
  ];
}

export function buildFerry() {
  const boat = new Model();
  const palette = ["#554437", "#885338", "#ac6944", "#c48350"];
  for (const side of [-1, 1]) {
    for (let row = 0; row < 4; row++) {
      const vertices: Point[] = [],
        faces: number[] = [];
      stations.forEach((t, i) => {
        vertices.push(hullPoint(t, row / 4, side), hullPoint(t, (row + 1) / 4, side));
        if (i) {
          const a = i * 2;
          faces.push(a - 2, a - 1, a, a - 1, a + 1, a);
        }
      });
      boat.add(surface(vertices, faces), palette[row]);
      const seam = stations.map((t) => hullPoint(t, (row + 1) / 4, side));
      boat.add(cord(seam, row === 3 ? 0.047 : 0.014, 18), row === 3 ? "#e3b37e" : "#855739");
    }
    // Curved stems close the ends and rise above the sheer.
    boat.beam([0, 0.18, side * 1.87], [0, 0.92, side * 2.15], 0.065, 0.044, "#a76c44");
  }
  for (const t of [-0.78, -0.5, -0.17, 0.2, 0.53, 0.8]) {
    const rib: Point[] = [];
    for (const [s, levels] of [
      [-1, [1, 0.6, 0]],
      [1, [0, 0.6, 1]],
    ] as const) {
      for (const l of levels) {
        const [x, y, z] = hullPoint(t, l, s);
        rib.push([x * 0.94, y + 0.017, z]);
      }
    }
    boat.add(cord(rib, 0.034), "#ad794b");
  }
  // The sole follows the inner hull above the highest bobbing waterline.
  for (let plank = 0; plank < 7; plank++) {
    const points: Point[] = [],
      faces: number[] = [];
    stations.forEach((t, i) => {
      const [halfWidth, y, z] = hullPoint(t, 0.4, 1);
      for (const edge of [plank, plank + 1]) points.push([halfWidth * ((2 * edge) / 7 - 1), y, z]);
      if (i) {
        const n = i * 2;
        faces.push(n - 2, n, n - 1, n - 1, n, n + 1);
      }
    });
    boat.add(surface(points, faces), ["#a9784f", "#b58355", "#ae7c52"][plank % 3]);
  }
  for (const z of [-0.73, 0.72]) {
    boat.add(board(1.46, 0.1, 0.31), "#d6a26c", 0, 0.32, z);
    boat.add(board(1.12, 0.012, 0.016, 0.004), "#aa794e", 0.02, 0.373, z - 0.067);
  }

  // The oar rests in a fork on the port rail and reaches down to the water.
  const blade: Point = [-1.52, 0.07, 1.32];
  boat.beam([0.07, 0.85, -1.3], blade, 0.043, 0.053, "#e4b87b");
  boat.add(
    new T.SphereGeometry(1, 8, 5).scale(0.145, 0.046, 0.46).rotateY(-0.54).rotateZ(0.26),
    "#c88e56",
    ...blade,
  );
  for (const dz of [-0.083, 0.083])
    boat.beam([-0.8, 0.41, 0.16], [-0.85, 0.62, 0.16 + dz], 0.025, 0.022, "#674e3e");
  boat.beam([0, 0.66, -1.85], [0, 1.37, -1.8], 0.043, 0.034, "#76563d");
  boat.beam([0, 1.36, -1.8], [0, 1.36, -1.43], 0.034, 0.03, "#876340");
  for (const y of [0.92, 1.27])
    boat.add(new T.CylinderGeometry(0.117, 0.117, 0.035, 8), "#70513d", 0, y, -1.43);
  boat.beam([0, 1.28, -1.43], [0, 1.36, -1.43], 0.012, 0.012, "#605042");
  for (const y of [1.02, 1.14])
    boat.add(new T.TorusGeometry(0.164, 0.008, 4, 12).rotateX(Math.PI / 2), "#c08a58", 0, y, -1.43);
  return boat.finish();
}

export function buildMooring() {
  const model = new Model();
  model.beam([0.96, -0.55, 1.38], [0.96, 0.7, 1.38], 0.12, 0.107, "#82684c");
  for (const h of [0.45, 0.5, 0.55])
    model.add(new T.TorusGeometry(0.113, 0.021, 5, 10).rotateX(Math.PI / 2), "#c3a879", 0.96, h, 1.38);
  model.add(
    cord(
      [
        [0.96, 0.52, 1.28],
        [0.74, 0.39, 1.39],
        [0.49, 0.42, 1.55],
        [0.28, 0.65, 1.78],
      ],
      0.022,
    ),
    "#d2b98c",
  );
  return model.finish();
}
