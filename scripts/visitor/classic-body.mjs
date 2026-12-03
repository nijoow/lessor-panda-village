import { MathUtils, Vector3 } from "three";
import { bodyUV, kerchiefUV } from "./classic-atlas.mjs";

const smooth = (a, b, v) => MathUtils.smoothstep(v, a, b);
const clamp = MathUtils.clamp;
const floorY = 0.0368976;
const fieldStep = 0.042;
const surface = () => ({ position: [], normal: [], uv: [], joints: [], weights: [], indices: [] });

export function brushFrame(t) {
  const center = new Vector3(0.33 * t * t, 0.68 - 0.095 * t + 0.815 * t * t, -0.245 - 1.43 * t + 0.46 * t * t);
  const tangent = new Vector3(0.66 * t, -0.095 + 1.63 * t, -1.43 + 0.92 * t).normalize();
  const across = new Vector3(-tangent.z, 0, tangent.x).normalize();
  return { center, tangent, across, up: across.clone().cross(tangent) };
}

// Closest point on the curved brush axis. An ellipsoidal end preserves the
// taper in profile as well as from behind, without pinching the last rings.
function brushSample(x, y, z) {
  let t = clamp((-z - 0.245) / 1.12, 0, 1);
  for (let i = 0; i < 3; i++) {
    const dx = 0.33 * t * t - x,
      dy = 0.68 - 0.095 * t + 0.815 * t * t - y,
      dz = -0.245 - 1.43 * t + 0.46 * t * t - z;
    const vx = 0.66 * t,
      vy = -0.095 + 1.63 * t,
      vz = -1.43 + 0.92 * t;
    t = clamp(
      t - (dx * vx + dy * vy + dz * vz) / (vx * vx + vy * vy + vz * vz + 0.66 * dx + 1.63 * dy + 0.92 * dz),
      -0.18,
      1.32,
    );
  }
  const dx = x - 0.33 * t * t,
    dy = y - (0.68 - 0.095 * t + 0.815 * t * t),
    dz = z - (-0.245 - 1.43 * t + 0.46 * t * t);
  const radius = 0.208 + 0.133 * smooth(0.055, 0.55, t) - 0.012 * smooth(0.68, 0.85, t);
  const cap = t < 0 ? t / 0.16 : Math.max(0, (t - 0.8) / 0.2);
  return { t, distance: Math.hypot(dx, dy, dz, cap * radius) - radius };
}

function ellipsoid(x, y, z, rx, ry, rz) {
  const a = x / rx,
    b = y / ry,
    c = z / rz,
    length = Math.hypot(a, b, c);
  return length < 1e-7 ? -Math.min(rx, ry, rz) : (length * (length - 1)) / Math.hypot(a / rx, b / ry, c / rz);
}

// Waist and neckline are landmarks on the standing sculpt, in rig units.
const waistY = 0.70;
const originalNeckY = 1.50;
const upperTorsoScale = 0.75;
export const neckY = waistY + upperTorsoScale * (originalNeckY - waistY);

function torso(x, y, z) {
  const h = y > waistY ? waistY + (y - waistY) / upperTorsoScale : y;
  const lower = ellipsoid(x, h - 0.891, z + 0.035 - 0.028 * (h - 0.74),
    0.508 + 0.046 * smooth(0.44, 1.12, h), 0.566, 0.415);
  // A broad, shallow rib cage continues up underneath the collar on all sides.
  const chest = ellipsoid(x, h - 1.19, z + 0.018, 0.49, 0.47, 0.398);
  return union(lower, chest, unionShare(lower, chest, 0.078), 0.078);
}

function chestRadius(angle, y) {
  const sn = Math.sin(angle), cs = Math.cos(angle);
  let inside = 0, outside = 0.72;
  for (let i = 0; i < 14; i++) {
    const r = (inside + outside) / 2;
    if (torso(r * sn, y, -0.018 + r * cs) <= 0) inside = r;
    else outside = r;
  }
  return (inside + outside) / 2;
}

function unionShare(a, b, width) {
  return clamp(0.5 + (0.5 * (a - b)) / width, 0, 1);
}
const union = (a, b, h, k) => a + (b - a) * h - k * h * (1 - h);

// One implicit skin runs from the chest through the haunches, soles and tail.
// Its blend factors also distribute joint weights on either side of each junction.
function sculpt(x, y, z, detail) {
  // Round off the underside of the haunch where its weight rests on the bench.
  const seat = (1 - smooth(-0.34, -0.1, z)) * (1 - smooth(0.18, 0.47, Math.abs(x)));
  y -= 0.056 * seat * smooth(0.21, 0.37, y) * (1 - smooth(0.49, 0.72, y));
  const trunk = torso(x, y, z);
  const right = Math.abs(x),
    cx = 0.266 + 0.015 * smooth(0.24, 0.68, y);
  const leg = ellipsoid(right - cx, y - 0.43, z + 0.117, 0.163 + 0.027 * smooth(0.23, 0.55, y) + 0.026 * (1 - smooth(cx-0.14,cx,right)), 0.329, 0.173);
  const px = right - 0.264,
    pz = z + 0.105;
  // Three soft toe lobes share a single pad. The heel stays short and the
  // underside stays broad enough for the animated heel-to-toe roll.
  const groove = Math.exp(-(((Math.abs(px) - 0.051) / 0.018) ** 2)) * smooth(0.028, 0.123, pz);
  const pawY = floorY + 0.095;
  let paw = ellipsoid(px, y - pawY, pz + 0.017 * groove, 0.182, y < pawY ? 0.095 : 0.132 - 0.021 * groove, 0.185);
  if (pz > 0 && pz < 0.31 && y < 0.32 && Math.abs(px) < 0.28) {
    for (const off of [-0.097, 0, 0.097]) {
      const outer = Math.abs(off) / 0.097;
      const toe = ellipsoid(px - off, y - 0.129 + 0.007 * outer, pz - 0.144 + 0.032 * outer, 0.07, 0.075, 0.083);
      paw = union(paw, toe, unionShare(paw, toe, 0.019), 0.019);
    }
  }
  const hp = unionShare(leg, paw, 0.07),
    limb = union(leg, paw, hp, 0.07);
  const hl = unionShare(trunk, limb, 0.105),
    fur = union(trunk, limb, hl, 0.105);
  const brush = z < 0.055 ? brushSample(x, y, z) : { t: 0, distance: 3 };
  const ht = unionShare(fur, brush.distance, 0.205);
  const value = union(fur, brush.distance, ht, 0.205);
  if (!detail) return value;
  return { t: clamp(brush.t, 0, 1), limb: hl * (1 - ht), paw: hp, tail: ht, groove };
}

function furAt(x, y, z, d) {
  const t = d.t;
  const base = 0.326 + 0.083 * smooth(0.29, 1.24, y);
  const toes = smooth(0.035, 0.145, z + 0.105) * (1 - smooth(0.13, 0.24, y));
  const leg = 0.252 + 0.073 * smooth(0.08, 0.42, y) + 0.095 * toes - 0.085 * d.groove;
  const cocoa = MathUtils.lerp(base, leg, d.limb);
  const azimuth = Math.atan2(y - (0.68 - 0.095 * t + 0.815 * t * t), x - 0.33 * t * t);
  const pigment = cocoa + 0.11 * d.tail * smooth(0.22, 0.46, t) * Math.sin(azimuth);
  const px = Math.abs(x) - 0.264,
    pz = z + 0.105;
  const bean = (dx, dz, rx, rz) => 1 - smooth(0.74, 1.1, Math.hypot((px - dx) / rx, (pz - dz) / rz));
  let pads = bean(0, -0.024, 0.083, 0.056);
  for (const off of [-0.081, 0, 0.081])
    pads = Math.max(pads, bean(off, 0.07 - (0.025 * Math.abs(off)) / 0.081, 0.033, 0.039));
  return bodyUV(pigment, pads * (1 - smooth(0.072, 0.105, y)) * d.limb, d.tail * t);
}

export function buildClassicBody(jointNames) {
  const mesh = surface();
  const bone = (name) => jointNames.indexOf(name);
  const hips = bone("hips"),
    spine = bone("spine");
  const hind = [".L", ".R"].map((side) => ["leg", "shin", "foot"].map((name) => bone(name + side)));
  const tail = ["tail.01", "tail.02", "tail.03"].map(bone);
  const step = fieldStep,
    origin = [-0.75, -0.064, -1.9],
    counts = [42, 44, 65];
  const [nx, ny, nz] = counts,
    plane = nx * ny,
    total = plane * nz,
    strides = [1, nx, plane];
  const values = new Float32Array(total),
    cell = new Int32Array(total).fill(-1);
  const corners = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  const edges = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        values[i + nx * j + plane * k] = sculpt(origin[0] + i * step, origin[1] + j * step, origin[2] + k * step);
      }
  const gradient = (x, y, z) =>
    new Vector3(
      sculpt(x + 0.001, y, z) - sculpt(x - 0.001, y, z),
      sculpt(x, y + 0.001, z) - sculpt(x, y - 0.001, z),
      sculpt(x, y, z + 0.001) - sculpt(x, y, z - 0.001),
    ).multiplyScalar(500);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const idx = i + nx * j + plane * k,
          first = values[idx] < 0;
        if (corners.every((c) => values[idx + c] < 0 === first)) continue;
        let sx = 0,
          sy = 0,
          sz = 0,
          hits = 0;
        for (const [a, b] of edges) {
          const va = values[idx + corners[a]],
            vb = values[idx + corners[b]];
          if (va < 0 === vb < 0) continue;
          const f = va / (va - vb);
          sx += (a & 1) + f * ((b & 1) - (a & 1));
          sy += ((a >> 1) & 1) + f * (((b >> 1) & 1) - ((a >> 1) & 1));
          sz += (a >> 2) + f * ((b >> 2) - (a >> 2));
          hits++;
        }
        const p = new Vector3(
          origin[0] + (i + sx / hits) * step,
          origin[1] + (j + sy / hits) * step,
          origin[2] + (k + sz / hits) * step,
        );
        const n = gradient(p.x, p.y, p.z);
        p.addScaledVector(n, -sculpt(p.x, p.y, p.z) / Math.max(0.01, n.lengthSq()));
        n.copy(gradient(p.x, p.y, p.z)).normalize();
        cell[idx] = mesh.position.length / 3;
        mesh.position.push(p.x, p.y, p.z);
        mesh.normal.push(n.x, n.y, n.z);
        const d = sculpt(p.x, p.y, p.z, true);
        mesh.uv.push(...furAt(p.x, p.y, p.z, d));
        const brush = d.tail * smooth(0.1, 0.32, d.t);
        const limb = d.limb * (1 - smooth(0.5, 0.74, p.y));
        const back = 1 - limb - brush,
          chest = smooth(0.75, 1.12, p.y);
        const foot = 1 - smooth(0.18, 0.34, p.y),
          thigh = smooth(0.32, 0.55, p.y);
        const leg = hind[Number(p.x > 0)],
          distal = smooth(0.26, 0.59, d.t),
          tip = smooth(0.56, 0.84, d.t);
        const influence = [
          [hips, back * (1 - chest)],
          [spine, back * chest],
          [leg[0], limb * (1 - foot) * thigh],
          [leg[1], limb * (1 - foot) * (1 - thigh)],
          [leg[2], limb * foot],
          [tail[0], brush * (1 - distal)],
          [tail[1], brush * distal * (1 - tip)],
          [tail[2], brush * distal * tip],
        ]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4);
        const sum = influence.reduce((s, pair) => s + pair[1], 0);
        for (const [joint, w] of influence) {
          mesh.joints.push(joint);
          mesh.weights.push(w / sum);
        }
      }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const idx = i + nx * j + plane * k;
        for (let a = 0; a < 3; a++) {
          if (values[idx] < 0 === values[idx + strides[a]] < 0) continue;
          const u = strides[(a + 1) % 3],
            v = strides[(a + 2) % 3];
          const p = cell[idx],
            q = cell[idx - u],
            r = cell[idx - u - v],
            s = cell[idx - v];
          if (Math.min(p, q, r, s) < 0) throw Error("Unclosed visitor skin");
          if (values[idx] < 0) mesh.indices.push(p, q, r, p, r, s);
          else mesh.indices.push(p, r, q, p, s, r);
        }
      }
  // Keep the absolute plant of the existing village foot and bench clips.
  for (const sign of [-1, 1]) {
    let low = Infinity;
    for (let i = 0; i < mesh.position.length; i += 3)
      if (mesh.position[i] * sign > 0) low = Math.min(low, mesh.position[i + 1]);
    for (let i = 0; i < mesh.position.length; i += 3)
      if (mesh.position[i] * sign > 0)
        mesh.position[i + 1] += (floorY - low) * (1 - smooth(0.1, 0.18, mesh.position[i + 1]));
  }
  return mesh;
}

export function buildKerchief(jointNames) {
  const mesh = surface(),
    rings = 76;
  // A rolled top binding, a thin turned hem, and a soft offset flap at the nape.
  const section = [
    [1, -0.012], [1, 0.008], [0.94, 0.017], [0.82, 0.019], [0.73, 0.009],
    [0.60, 0.005], [0.40, 0.008], [0.065, 0.009], [0.016, 0.008], [0, 0.002],
    [0.026, -0.007], [0.40, -0.012], [0.93, -0.013],
  ];
  const creaseY = a => neckY-0.059 + 0.015*Math.sin(a+0.4) + 0.007*Math.cos(2*a);
  function point(angle, v, depth) {
    const sn = Math.sin(angle), cs = Math.cos(angle);
    const distance = (center) => Math.abs(Math.atan2(Math.sin(angle-center), Math.cos(angle-center)));
    const tip = (center, width) => Math.max(0, 1 - (Math.sqrt(distance(center)**2 + 0.0012) - 0.035) / width);
    const front = tip(0.025, 1.21);
    const back = tip(2.66, 0.91);
    const top = neckY + 0.041 - 0.012 * cs;
    const hem = top - (0.090 + 0.323 * front + 0.134 * back);
    const y = MathUtils.lerp(hem, top, v);
    const roll = 0.010 * Math.sin(2 * angle - 4 * v) * Math.sin(Math.PI * v);
    const fold = 0.027 * Math.exp(-(((y-creaseY(angle)-0.023)/0.025)**2));
    const r = chestRadius(angle, y) + 0.014 + depth + roll + fold;
    return new Vector3(r * sn, y, -0.018 + r * cs);
  }
  const spine = jointNames.indexOf("spine"),
    head = jointNames.indexOf("head"),
    n = section.length;
  for (let j = 0; j < rings; j++) {
    const angle = (2 * Math.PI * j) / rings;
    for (let k = 0; k < n; k++) {
      const [v, depth] = section[k],
        p = point(angle, v, depth);
      const prev = section[(k + n - 1) % n],
        next = section[(k + 1) % n];
      const along = point(angle, next[0], next[1]).sub(point(angle, prev[0], prev[1]));
      const around = point(angle + 0.001, v, depth).sub(point(angle - 0.001, v, depth));
      const normal = along.cross(around).normalize();
      mesh.position.push(...p.toArray());
      mesh.normal.push(...normal.toArray());
      const crease = Math.exp(-(((p.y-creaseY(angle))/0.017)**2));
      mesh.uv.push(...kerchiefUV(v, 0.31 + 0.29*Math.cos(2*angle+v*2) - 0.92*crease));
      const follow = 0.22 * smooth(neckY - 0.09, neckY + 0.04, p.y);
      mesh.joints.push(spine, head, 0, 0);
      mesh.weights.push(1 - follow, follow, 0, 0);
      const a = j * n + k,
        b = ((j + 1) % rings) * n + k,
        c = ((j + 1) % rings) * n + ((k + 1) % n),
        d = j * n + ((k + 1) % n);
      mesh.indices.push(a, d, c, a, c, b);
    }
  }
  return mesh;
}
