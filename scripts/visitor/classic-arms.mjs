import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { armUV } from "./classic-atlas.mjs";

// Shoulder socket, upper arm, elbow, wrist, then the rounded mitten. Stations
// are in the same open bind pose as the village rig. Mirror one sculpt so the
// two paws have the same palm construction, including the inward-facing pads.
const stations = [
  [0.335, 1.175, 0.008, 0, 0],
  [0.407, 1.157, 0.005, 0.122, 0.132],
  [0.493, 1.122, 0.005, 0.158, 0.157],
  [0.58, 1.071, 0.02, 0.149, 0.150],
  [0.66, 1.02, 0.05, 0.13, 0.128],
  [0.724, 0.975, 0.082, 0.120, 0.114],
  [0.78, 0.935, 0.117, 0.107, 0.101],
  [0.816, 0.912, 0.145, 0.117, 0.104],
  [0.867, 0.878, 0.178, 0.152, 0.123],
  [0.918, 0.845, 0.205, 0.153, 0.117],
  [0.962, 0.820, 0.231, 0.126, 0.093],
  [0.993, 0.805, 0.247, 0.078, 0.061],
  [1.011, 0.798, 0.255, 0, 0],
];
export const armLengthScale = 0.78;
const shoulderAnchor = new Vector3(0.498, 1.124, 0);
const centers = new CatmullRomCurve3(
  stations.map(([x,y,z], i) => {
    const p = new Vector3(x,y,z);
    if (i < 2) return p;
    return p.sub(shoulderAnchor).multiplyScalar(armLengthScale).add(shoulderAnchor);
  }),
  false,
  "catmullrom",
);
const radii = new CatmullRomCurve3(
  stations.map((s,i) => {
    const fill = i >= 5 && i <= 7 ? 0.014 : 0;
    return new Vector3(0.89*s[3]+fill, 0.91*s[4]+fill, 0);
  }),
  false,
  "catmullrom",
);
const soft = (a, b, t) => MathUtils.smoothstep(t, a, b);

function surface(t, u) {
  const axis = centers.getTangent(t),
    center = centers.getPoint(t),
    r = radii.getPoint(t);
  const outer = new Vector3(1, 0, 0).addScaledVector(axis, -axis.x).normalize();
  const width = new Vector3().crossVectors(axis, outer);
  const angle = u * Math.PI * 2;
  const thumb = 0.024 * Math.exp(-(((t - 0.745) / 0.075) ** 2)) * Math.max(0, Math.cos(angle - 2.15)) ** 6;
  return center
    .addScaledVector(outer, (r.y + thumb) * Math.cos(angle))
    .addScaledVector(width, (r.x + thumb) * Math.sin(angle));
}

export function buildClassicArms(jointNames) {
  const data = { position: [], normal: [], uv: [], joints: [], weights: [], indices: [] };
  const rows = 28,
    segments = 24;
  for (const side of [-1, 1]) {
    const base = data.position.length / 3;
    const suffix = side < 0 ? ".L" : ".R";
    const joints = ["spine", "arm" + suffix, "forearm" + suffix, "hand" + suffix].map((n) => jointNames.indexOf(n));
    if (joints.includes(-1)) throw new Error("Classic forepaw is missing an arm joint");
    for (let row = 0; row <= rows; row++) {
      const t = row / rows,
        shoulder = soft(0.035, 0.24, t),
        elbow = soft(0.235, 0.49, t),
        wrist = soft(0.445, 0.68, t);
      for (let col = 0; col <= segments; col++) {
        const u = col / segments,
          p = surface(t, u);
        let n;
        if (row === 0 || row === rows) {
          n = centers.getTangent(t).multiplyScalar(row === 0 ? -1 : 1);
        } else {
          const around = surface(t, u + 0.0002).sub(surface(t, u - 0.0002));
          const along = surface(t + 0.0002, u).sub(surface(t - 0.0002, u));
          n = around.cross(along).normalize();
        }
        data.position.push(side * p.x, p.y, p.z);
        data.normal.push(side * n.x, n.y, n.z);
        data.uv.push(...armUV(u, t));
        data.joints.push(...joints);
        data.weights.push(
          1 - shoulder,
          shoulder * (1 - elbow),
          shoulder * elbow * (1 - wrist),
          shoulder * elbow * wrist,
        );
        if (row === rows || col === segments) continue;
        const a = base + row * (segments + 1) + col,
          b = a + segments + 1;
        if (row > 0) data.indices.push(...(side > 0 ? [a, a + 1, b] : [a, b, a + 1]));
        if (row < rows - 1) data.indices.push(...(side > 0 ? [a + 1, b + 1, b] : [a + 1, b, b + 1]));
      }
    }
  }
  return data;
}
