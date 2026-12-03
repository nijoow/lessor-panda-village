import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { faceAtlasWidth, featureUV } from "./classic-atlas.mjs";
import { neckY } from "./classic-body.mjs";

const TAU = 2 * Math.PI;
export const crown = 1.075;
// Height above the chin, half-width, front and rear depth of each cross-section.
const profile = [
  [0, 0, 0.015, 0.015],
  [0.012, 0.32, 0.31, -0.249],
  [0.045, 0.49, 0.45, -0.369],
  [0.104, 0.61, 0.555, -0.46],
  [0.196, 0.689, 0.612, -0.552],
  [0.322, 0.726, 0.646, -0.619],
  [0.445, 0.727, 0.648, -0.65],
  [0.567, 0.704, 0.62, -0.653],
  [0.714, 0.66, 0.555, -0.614],
  [0.855, 0.567, 0.458, -0.524],
  [0.979, 0.403, 0.315, -0.382],
  [1.048, 0.223, 0.159, -0.217],
  [crown, 0, -0.027, -0.027],
];
const soft = (a, b, x) => MathUtils.smoothstep(x, a, b);

export function sectionAt(h) {
  let i = 0;
  while (i + 2 < profile.length && h > profile[i + 1][0]) i++;
  const a = profile[i],
    b = profile[i + 1],
    span = b[0] - a[0];
  const t = MathUtils.clamp((h - a[0]) / span, 0, 1);
  const left = profile[Math.max(0, i - 1)],
    right = profile[Math.min(profile.length - 1, i + 2)];
  // Non-uniform cubic tangents. Suppress overshoot where the silhouette turns.
  return [1, 2, 3].map((k) => {
    const slope = (b[k] - a[k]) / span;
    const tangent = (p, q, d) =>
      Math.sign(d) !== Math.sign(slope)
        ? 0
        : Math.sign(slope) * Math.min(2 * Math.abs(slope), Math.abs((q[k] - p[k]) / (q[0] - p[0])));
    const ma = tangent(left, b, i ? a[k] - left[k] : slope);
    const mb = tangent(a, right, i + 2 < profile.length ? right[k] - b[k] : slope);
    return MathUtils.lerp(a[k], b[k], t * t * (3 - 2 * t)) + span * t * (1 - t) * (ma * (1 - t) - mb * t);
  });
}

function tuft(h, c) {
  // The top and lower cheek tips turn into the jaw, and disappear behind the ears.
  const lateral = 1 - soft(0.05, 0.6, Math.abs(c - 0.09));
  return (
    lateral *
    (0.042 * Math.exp(-(((h - 0.375) / 0.14) ** 2)) +
      0.039 * Math.exp(-(((h - 0.445) / 0.061) ** 2)) +
      0.023 * Math.exp(-(((h - 0.307) / 0.058) ** 2)))
  );
}
export function faceX(width, h, s, c) {
  return (width + tuft(h, c)) * s;
}
function skinPoint(angle, h, cross = sectionAt(h)) {
  const [width, front, back] = cross,
    s = Math.sin(angle),
    c = Math.cos(angle);
  const x = faceX(width, h, s, c);
  const muzzle =
    0.096 *
    Math.exp(-((x / 0.31) ** 4) - ((h - 0.239) / 0.195) ** 4) *
    soft(0.38, 0.91, c) *
    soft(0.008, 0.1, h);
  return new Vector3(x, neckY + h, (front + back) / 2 + ((front - back) / 2) * c + muzzle);
}

// Position ornaments against the actual curved cheek surface.
function frontDepth(x, h) {
  const cross = sectionAt(h);
  let a = 0,
    b = Math.PI / 2;
  for (let i = 0; i < 14; i++) {
    const t = (a + b) / 2;
    if (faceX(cross[0], h, Math.sin(t), Math.cos(t)) < Math.abs(x)) a = t;
    else b = t;
  }
  return skinPoint((a + b) / 2, h, cross).z;
}

export function buildClassicHead(jointNames) {
  const mesh = { position: [], normal: [], uv: [], joints: [], weights: [], indices: [] };
  const bone = jointNames.indexOf("head");
  function vertex(p, uv, n = new Vector3()) {
    mesh.position.push(p.x, p.y, p.z);
    mesh.normal.push(n.x, n.y, n.z);
    mesh.uv.push(...uv);
    mesh.joints.push(bone, 0, 0, 0);
    mesh.weights.push(1, 0, 0, 0);
    return mesh.position.length / 3 - 1;
  }
  const columns = 72,
    rows = 36;
  for (let j = 0; j <= rows; j++) {
    const h = (crown * (1 - Math.cos((Math.PI * j) / rows))) / 2,
      cross = sectionAt(h);
    for (let i = 0; i <= columns; i++) {
      const u = i / columns,
        a = TAU * (u - 0.5);
      let n;
      if (!j || j === rows) n = new Vector3(0, j ? 1 : -1, 0);
      else {
        const around = skinPoint(a + 0.001, h, cross).sub(skinPoint(a - 0.001, h, cross));
        const up = skinPoint(a, h + 0.0002).sub(skinPoint(a, h - 0.0002));
        n = around.cross(up).normalize();
      }
      const k = vertex(
        skinPoint(a, h, cross),
        [(0.003 + 0.994 * u) * faceAtlasWidth, 0.003 + 0.994 * (1 - h / crown)],
        n,
      );
      if (j === rows || i === columns) continue;
      const above = k + columns + 1;
      if (j) mesh.indices.push(k, k + 1, above);
      if (j < rows - 1) mesh.indices.push(k + 1, above + 1, above);
    }
  }

  // Ears and bead features are closed concentric contours. The front faces
  // look down +Z. Normals are shared continuously over the raised ear rims.
  function shell(outline, layers, point, flip = false) {
    const first = mesh.position.length / 3,
      size = outline.length;
    const triangle = (a, b, c) => mesh.indices.push(a, ...(flip ? [c, b] : [b, c]));
    const rings = [];
    for (const layer of layers) {
      const scale = layer[0],
        ids = [];
      for (let i = 0; i < (scale === 0 ? 1 : size); i++) {
        const [p, rgb] = point(outline[i], layer);
        ids.push(vertex(p, featureUV(rgb)));
      }
      const prev = rings.at(-1);
      if (prev)
        for (let i = 0; i < size; i++) {
          const j = (i + 1) % size;
          if (prev.length === 1) triangle(prev[0], ids[i], ids[j]);
          else if (ids.length === 1) triangle(prev[j], prev[i], ids[0]);
          else {
            triangle(prev[i], ids[i], ids[j]);
            triangle(prev[i], ids[j], prev[j]);
          }
        }
      rings.push(ids);
    }
    // Area-weight the normal at each vertex, including the two closing poles.
    const p = new Vector3(),
      q = new Vector3(),
      r = new Vector3();
    const faceCount = 2 * size * (layers.length - 2);
    for (let i = mesh.indices.length - 3 * faceCount; i < mesh.indices.length; i += 3) {
      const [a, b, c] = mesh.indices.slice(i, i + 3);
      p.fromArray(mesh.position, 3 * a);
      q.fromArray(mesh.position, 3 * b);
      r.fromArray(mesh.position, 3 * c);
      q.sub(p).cross(r.sub(p));
      for (const k of [a, b, c]) {
        mesh.normal[3 * k] += q.x;
        mesh.normal[3 * k + 1] += q.y;
        mesh.normal[3 * k + 2] += q.z;
      }
    }
    for (let i = first; i < mesh.position.length / 3; i++)
      p.fromArray(mesh.normal, 3 * i)
        .normalize()
        .toArray(mesh.normal, 3 * i);
  }
  // Rounded triangular ear, with a hollow bowl, thick ivory edge and ginger nape.
  const earCenter = [0.493, 0.972];
  const curve = new CatmullRomCurve3(
    [
      [0.654, 0.903],
      [0.668, 1.109],
      [0.631, 1.249],
      [0.578, 1.277],
      [0.48, 1.238],
      [0.346, 1.143],
      [0.246, 0.995],
      [0.291, 0.876],
      [0.446, 0.808],
      [0.598, 0.825],
    ].map(([x, y]) => new Vector3(x - earCenter[0], y - earCenter[1], 0)),
    true,
    "centripetal",
  );
  const outline = Array.from({ length: 36 }, (_, i) => curve.getPointAt(i / 36));
  const earLayers = [
    [0, 0.073, [93, 51, 39]],
    [0.32, 0.079, [106, 57, 41]],
    [0.57, 0.105, [135, 77, 53]],
    [0.65, 0.132, [151, 93, 69]],
    [0.695, 0.152, [218, 183, 152]],
    [0.75, 0.165, [245, 226, 198]],
    [0.875, 0.151, [247, 230, 203]],
    [0.967, 0.106, [240, 220, 193]],
    [1, 0.046, [231, 209, 179]],
    [0.965, -0.011, [232, 210, 182]],
    [0.81, -0.079, [229, 201, 168]],
    [0.47, -0.122, [219, 176, 135]],
    [0, -0.135, [204, 143, 98]],
  ];
  for (const side of [-1, 1])
    shell(
      outline,
      earLayers,
      (p, [s, z, color]) => {
        const x = earCenter[0] + p.x * s,
          h = earCenter[1] + p.y * s;
        const root = (1 - soft(0.836, 1.015, h)) * (z < 0.05 ? 1 : 0.62);
        const rgb = color.map((c, k) => MathUtils.lerp(c, [175, 86, 46][k], root));
        return [new Vector3(side * (x + 0.23 * z), neckY + h, -0.075 + z - 0.35 * (x - earCenter[0])), rgb];
      },
      side < 0,
    );

  const circle = (count) =>
    Array.from(
      { length: count },
      (_, i) => new Vector3(Math.cos((TAU * i) / count), Math.sin((TAU * i) / count), 0),
    );
  const iris = circle(24);
  for (const side of [-1, 1]) {
    const cx = side * 0.229,
      cy = 0.478;
    const depth = frontDepth(cx, cy);
    shell(
      iris,
      [
        [0, 0.054, [68, 42, 35]],
        [0.46, 0.048, [60, 36, 30]],
        [0.82, 0.032, [51, 31, 27]],
        [1, 0.003, [43, 29, 26]],
        [0.86, -0.015, [50, 32, 26]],
        [0, -0.021, [50, 32, 26]],
      ],
      (p, [s, z, rgb]) => {
        const dx = 0.065 * s * p.x,
          dy = 0.075 * s * p.y;
        return [new Vector3(cx + dx, neckY + cy + dy, depth + z - side * 0.3 * dx - 0.08 * dy), rgb];
      },
    );
    const gx = cx - 0.018,
      gy = cy + 0.025;
    shell(
      circle(12),
      [
        [0, 0.003],
        [0.78, 0.002],
        [1, 0],
        [0, -0.003],
      ],
      (p, [s, z]) => {
        const dx = 0.0115 * s * p.x,
          dy = 0.0122 * s * p.y;
        return [
          new Vector3(
            gx + dx,
            neckY + gy + dy,
            depth + 0.052 + z - side * 0.3 * (gx + dx - cx) - 0.08 * (gy + dy - cy),
          ),
          [255, 245, 223],
        ];
      },
    );
  }
  const noseCurve = new CatmullRomCurve3(
    [
      [0.068, 0.018],
      [0.052, 0.042],
      [0, 0.049],
      [-0.055, 0.041],
      [-0.07, 0.015],
      [-0.045, -0.019],
      [0, -0.049],
      [0.046, -0.02],
    ].map(([x, y]) => new Vector3(x, y, 0)),
    true,
  );
  const nose = Array.from({ length: 24 }, (_, i) => noseCurve.getPointAt(i / 24));
  shell(
    nose,
    [
      [0, 0.048, [87, 55, 43]],
      [0.66, 0.041, [81, 50, 39]],
      [0.94, 0.023, [68, 41, 32]],
      [1, 0.006, [61, 37, 30]],
      [0, -0.013, [61, 37, 30]],
    ],
    (p, [s, z, rgb]) => {
      const x = s * p.x,
        h = 0.367 + s * p.y;
      return [new Vector3(x, neckY + h, frontDepth(x, h) + z), rgb];
    },
  );
  return mesh;
}
