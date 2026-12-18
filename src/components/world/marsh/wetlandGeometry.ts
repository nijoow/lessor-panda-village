import * as T from "three";
import { Model, surface, tau, type Point } from "./model";

// Five vertices fold a tapered leaf around its midrib. Start and end can
// straddle the crown for a pendant willow spray or rise from a sedge root.
function leaf(start: Point, end: Point, width: number, yaw: number, arch: number) {
  const mx = (start[0] + end[0]) / 2,
    my = (start[1] + end[1]) / 2 + arch,
    mz = (start[2] + end[2]) / 2;
  const dx = Math.cos(yaw) * width,
    dz = Math.sin(yaw) * width;
  return surface(
    [start, [mx - dx, my, mz - dz], [mx, my + width * 0.48, mz], [mx + dx, my, mz + dz], end],
    [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3],
  );
}

export function buildReeds() {
  const model = new Model();
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4,
      r = Math.sqrt(i) * 0.22,
      x = r * Math.cos(a),
      z = r * Math.sin(a);
    const h = 0.68 + 0.57 * (0.5 + 0.5 * Math.cos(i * 8.2));
    for (let j = 0; j < 3; j++) {
      const d = a + j * 2.21,
        reach = 0.19 + 0.16 * (j % 2);
      model.add(
        leaf(
          [x, -0.09, z],
          [x + reach * Math.cos(d), h * (0.55 + j * 0.13), z + reach * Math.sin(d)],
          0.042 + j * 0.008,
          d + Math.PI / 2,
          0.15,
        ),
        ["#85975e", "#adb67a", "#70895c"][j],
      );
    }
    if (i % 3 === 0) {
      const top: Point = [x + 0.12 * Math.cos(a), h + 0.18, z + 0.12 * Math.sin(a)];
      model.beam([x, 0, z], top, 0.019, 0.012, "#9c9f68", 5);
      model.add(new T.CapsuleGeometry(0.047, 0.22, 2, 6), "#955e3d", top[0], top[1] - 0.12, top[2]);
    }
  }
  return model.finish();
}

// Unequal concentric terraces form a tidal mud bank, a moss lip and a grassy crest.
export function buildIslet() {
  const model = new Model();
  const rings: Point[][] = [];
  for (const [radius, height] of [
    [0.51, -0.24],
    [0.5, 0.15],
    [0.45, 0.36],
    [0.38, 0.46],
    [0.28, 0.69],
    [0.014, 0.79],
  ]) {
    rings.push(
      Array.from({ length: 22 }, (_, i) => {
        const a = (i * tau) / 22,
          r = radius * (1 + 0.086 * Math.sin(3 * a + 0.4) + 0.05 * Math.cos(5 * a));
        return [
          r * Math.cos(a) + 0.045 * height,
          height + 0.07 * Math.sin(3 * a) * radius,
          r * Math.sin(a),
        ];
      }),
    );
  }
  for (let row = 1; row < rings.length; row++) {
    const indices: number[] = [];
    for (let i = 0; i < 22; i++) {
      const j = (i + 1) % 22;
      indices.push(i, i + 22, j, j, i + 22, j + 22);
    }
    model.add(
      surface([...rings[row - 1], ...rings[row]], indices),
      ["#716a59", "#979276", "#8f9e6d", "#9ba970", "#9aaa73"][row - 1],
    );
  }
  const crest = rings[rings.length - 1];
  model.add(
    surface(
      crest,
      crest.slice(2).flatMap((_, i) => [0, i + 2, i + 1]),
    ),
    "#9aaa73",
  );
  return model.finish();
}

export function buildWillow() {
  const model = new Model();
  const fork: Point = [0.19, 1.48, 0.05];
  model.beam([0, 0, 0], fork, 0.26, 0.155, "#88755c", 9);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4,
      r = 0.64 + (0.54 * (i % 3)) / 2;
    const top: Point = [Math.cos(a) * r, 2.54 + 0.55 * Math.cos(i * 3.6), Math.sin(a) * r];
    const elbow: Point = [top[0] * 0.72, 1.74 + 0.14 * (i % 2), top[2] * 0.72];
    model.beam(fork, elbow, 0.118, 0.09, "#88755c");
    model.beam(elbow, top, 0.092, 0.058, "#99856c");
    // A faceted umbrella of foliage with scalloped edges and trailing sprays.
    const crown: Point[] = [[top[0], top[1] + 0.57, top[2]]],
      faces: number[] = [];
    for (let j = 0; j < 11; j++) {
      const d = (j * tau) / 11 + a;
      const dx = Math.cos(d),
        dz = Math.sin(d),
        reach = 0.78 + 0.13 * Math.cos(j * 7 + i);
      const tip: Point = [top[0] + dx * reach, top[1] - 0.31 - 0.3 * (j % 2), top[2] + dz * reach];
      crown.push([top[0] + 0.57 * dx, top[1] + 0.32, top[2] + 0.57 * dz], tip);
      const n = 1 + 2 * j,
        next = 1 + 2 * ((j + 1) % 11);
      faces.push(0, next, n, n, next, next + 1, n, next + 1, n + 1);
      model.add(
        leaf(
          [top[0] + dx * 0.46, top[1] + 0.35, top[2] + dz * 0.46],
          [tip[0] + 0.065 * dx, tip[1] - 0.28 - 0.42 * Math.abs(Math.sin(j + i)), tip[2] + 0.065 * dz],
          0.11 + 0.035 * (j % 2),
          d + Math.PI / 2,
          0.21,
        ),
        ["#8ca370", "#7f9a68", "#9eae7b"][(j + i) % 3],
      );
    }
    model.add(surface(crown, faces), ["#819c74", "#799775", "#91a67c"][i % 3]);
  }
  return model.finish();
}

export function buildLilyRaft() {
  const model = new Model();
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4,
      x = Math.sqrt(i) * 0.3 * Math.cos(a),
      z = Math.sqrt(i) * 0.3 * Math.sin(a);
    const r = 0.19 + 0.08 * (0.5 + 0.5 * Math.cos(i * 3)),
      vertices: Point[] = [[x, 0.013, z]],
      faces: number[] = [];
    for (let j = 0; j <= 15; j++) {
      const t = a + (j * (tau - 0.51)) / 15;
      vertices.push([x + r * Math.cos(t), 0.026 + 0.012 * Math.cos(3 * t), z + r * 0.86 * Math.sin(t)]);
      if (j) faces.push(0, j + 1, j);
    }
    model.add(surface(vertices, faces), i % 2 ? "#89ab7f" : "#719682");
    if (i === 0 || i === 5) {
      for (let j = 0; j < 13; j++) {
        const d = j * 2.4,
          reach = j < 8 ? 0.15 : 0.093;
        model.add(
          leaf(
            [x, 0.044, z],
            [x + reach * Math.cos(d), j < 8 ? 0.13 : 0.19, z + reach * Math.sin(d)],
            0.046,
            d + Math.PI / 2,
            -0.012,
          ),
          j < 8 ? "#e6a8a1" : "#f5d6bd",
        );
      }
      model.add(new T.IcosahedronGeometry(0.045), "#edbd6a", x, 0.12, z);
    }
  }
  return model.finish();
}
