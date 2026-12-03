import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { faceAtlasWidth, eyeUV, earUV, noseUV } from "./classic-atlas.mjs";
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
    (0.039 * Math.exp(-(((h - 0.357) / 0.145) ** 2)) +
      0.068 * Math.exp(-(((h - 0.438 - 0.024 * c) / 0.041) ** 2)) +
      0.044 * Math.exp(-(((h - 0.327 - 0.017 * c) / 0.037) ** 2)))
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
  const ax = Math.abs(x);
  // Paired whisker pads, a chin and soft eye sockets under the crown of fur.
  const pad = 0.030 * Math.exp(-(((ax - 0.133) / 0.134) ** 2) - ((h - 0.266) / 0.088) ** 2);
  const chin = 0.011 * Math.exp(-((x / 0.13) ** 2) - ((h - 0.169) / 0.056) ** 2);
  const orbit = ((ax - 0.229) / 0.100) ** 2 + ((h - 0.478) / 0.112) ** 2;
  const socket = 0.011 * Math.exp(-(((orbit - 0.89) / 0.45) ** 2)) - 0.018 * Math.exp(-orbit * 1.5);
  const brow = 0.014 * Math.exp(-(((ax - 0.235) / 0.11) ** 2) - ((h - 0.68) / 0.063) ** 2);
  const sculpt = soft(0.57, 0.91, c) * (pad + chin + socket + brow);
  return new Vector3(x, neckY + h, (front + back) / 2 + ((front - back) / 2) * c + muzzle + sculpt);
}

// Position ornaments against the actual curved cheek surface.
function angleAtX(x, h) {
  const cross = sectionAt(h);
  let a = 0,
    b = Math.PI / 2;
  for (let i = 0; i < 14; i++) {
    const t = (a + b) / 2;
    if (faceX(cross[0], h, Math.sin(t), Math.cos(t)) < Math.abs(x)) a = t;
    else b = t;
  }
  return Math.sign(x) * (a + b) / 2;
}

function frontDepth(x, h) {
  return skinPoint(angleAtX(x, h), h).z;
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
        const [p, uv] = point(outline[i], layer);
        ids.push(vertex(p, uv));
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
  // The atlas follows the cross-section from the bowl to the ivory rim and down the nape.
  const earLayers = [
    [0, 0.073], [0.32, 0.079], [0.57, 0.105], [0.65, 0.132], [0.695, 0.152],
    [0.75, 0.165], [0.875, 0.151], [0.967, 0.106], [1, 0.046],
    [0.965, -0.011], [0.81, -0.079], [0.47, -0.122], [0, -0.135],
  ].map(([radius, depth], i) => [radius, depth, i / 12]);
  for (const side of [-1, 1])
    shell(
      outline,
      earLayers,
      (p, [s, z, rim]) => {
        const x = earCenter[0] + p.x * s, h = earCenter[1] + p.y * s;
        return [
          new Vector3(side * (x + 0.23 * z), neckY + h, -0.075 + z - 0.35 * (x - earCenter[0])),
          earUV((h - 0.803) / 0.482, rim),
        ];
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
        [0, 0.065], [0.43, 0.059], [0.76, 0.044], [0.94, 0.022],
        [1, 0.005], [0.89, -0.013], [0, -0.026],
      ],
      (p, [s, z]) => {
        const dx = 0.077 * s * p.x, dy = 0.086 * s * p.y;
        return [
          new Vector3(cx + dx, neckY + cy + dy, depth + z - side * 0.31 * dx - 0.09 * dy),
          eyeUV(s * p.x, s * p.y),
        ];
      },
    );
    // A crescent of the same facial fur overlaps the upper rim and sinks into
    // the socket at both corners. The exposed pupil remains a glossy surface.
    const lid = (angle, t) => {
      const arch = Math.max(0, Math.sin(angle));
      const radius = MathUtils.lerp(0.992 - 0.095 * arch, 1.006 + 0.22 * arch, t);
      const dx = 0.077 * radius * Math.cos(angle), dy = 0.086 * radius * arch;
      const x = cx + dx, h = cy + dy;
      const corner = soft(0.02, 0.54, arch);
      const edge = depth + 0.016 + 0.015 * arch - side * 0.31 * dx - 0.09 * dy;
      const z = MathUtils.lerp(frontDepth(x, h) - 0.003, edge, (1 - t) * corner) +
        0.003 * corner * Math.sin(Math.PI * t);
      return new Vector3(x, neckY + h, z);
    };
    const rim = [];
    for (let i = 0; i <= 18; i++) {
      const angle = Math.PI * (0.015 + 0.97 * i / 18);
      const strip = [];
      for (const t of [0, 0.46, 1]) {
        const p = lid(angle, t), h = p.y - neckY;
        const normal = lid(angle, t + 0.002).sub(lid(angle, t - 0.002))
          .cross(lid(angle + 0.001, t).sub(lid(angle - 0.001, t))).normalize();
        strip.push(vertex(p, [(0.003 + 0.994 * (0.5 + angleAtX(p.x, h) / TAU)) * faceAtlasWidth,
          0.003 + 0.994 * (1 - h / crown)], normal));
      }
      const last = rim.at(-1);
      if (last) for (let k = 0; k < 2; k++) mesh.indices.push(last[k], last[k + 1], strip[k],
        last[k + 1], strip[k + 1], strip[k]);
      rim.push(strip);
    }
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
        const dx = 0.0128 * s * p.x,
          dy = 0.0139 * s * p.y;
        return [
          new Vector3(
            gx + dx,
            neckY + gy + dy,
            depth + 0.062 + z - side * 0.3 * (gx + dx - cx) - 0.08 * (gy + dy - cy),
          ),
          eyeUV(-1, -1),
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
      [0, 0.049], [0.32, 0.047], [0.55, 0.044], [0.74, 0.039],
      [0.93, 0.026], [1, 0.006], [0, -0.013],
    ],
    (p, [s, z]) => {
      const x = s * p.x, y = s * p.y, h = 0.367 + y;
      const nostril = Math.exp(-(((Math.abs(x) - 0.040) / 0.011) ** 2) - ((y - 0.005) / 0.008) ** 2);
      return [new Vector3(x, neckY + h, frontDepth(x, h) + z - 0.009 * nostril), noseUV(x / 0.071, y / 0.050)];
    },
  );
  return mesh;
}
