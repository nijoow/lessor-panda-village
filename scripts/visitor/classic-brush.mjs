import { MathUtils, Vector3 } from "three";
import { brushUV } from "./classic-atlas.mjs";

// The first ring sits inside the rump. The brush has a round cross-section
// normal to its centerline, including where the tip turns across the back.
const centerAt = (t) => new Vector3(
  0.55 * t * t,
  0.744 - 0.11 * Math.sin(Math.PI * t) + 0.41 * t * t,
  -0.39 - 1.50 * t,
);
export function brushFrame(t) {
  const center = centerAt(t);
  const tangent = new Vector3(1.10 * t, -0.11 * Math.PI * Math.cos(Math.PI * t) + 0.82 * t, -1.50).normalize();
  const across = new Vector3(-tangent.z, 0, tangent.x).normalize();
  return { center, tangent, across, up: across.clone().cross(tangent) };
}

function radiusAt(t) {
  const root = 0.22 + 0.106 * MathUtils.smoothstep(t, 0.12, 0.48);
  const taper = 1 - 0.13 * MathUtils.smoothstep(t, 0.59, 0.84);
  const pole = t < 0.11 ? (0.11 - t) / 0.11 : Math.max(0, (t - 0.82) / 0.18);
  return root * taper * Math.sqrt(Math.max(0, 1 - pole * pole));
}

function brushPoint(t, angle) {
  const { center, across, up } = brushFrame(t);
  const r = radiusAt(t);
  return center.addScaledVector(across, r * Math.cos(angle)).addScaledVector(up, r * Math.sin(angle));
}

const rows = 40, sides = 28;
const ringPhase = i => (1 - Math.cos(Math.PI * i / rows)) / 2;
export const brushVertexKey = (x, y, z) => [x, y, z].map(v => Math.round(v * 10000)).join(",");

export function brushSilhouetteAnchors() {
  const anchors = new Set();
  for (const i of [8, 12, 16, 19, 21, 24, 27, 30, 33, 36, 38]) {
    for (let j = 0; j < sides; j += 2) {
      const p = brushPoint(ringPhase(i), 2 * Math.PI * j / sides);
      anchors.add(brushVertexKey(p.x, p.y, p.z));
    }
  }
  return anchors;
}

export function buildClassicBrush(jointNames) {
  const mesh = { position: [], normal: [], uv: [], joints: [], weights: [], indices: [] };
  const joints = ["hips", "tail.01", "tail.02", "tail.03"].map(name => jointNames.indexOf(name));
  if (joints.includes(-1)) throw new Error("Missing visitor brush joint");
  for (let i = 0; i <= rows; i++) {
    // Extra rings at the two poles keep the cap round at grazing angles.
    const t = ringPhase(i);
    const root = MathUtils.smoothstep(t, 0.025, 0.26);
    const second = MathUtils.smoothstep(t, 0.23, 0.59), third = MathUtils.smoothstep(t, 0.55, 0.84);
    for (let j = 0; j <= sides; j++) {
      const u = j / sides, angle = 2 * Math.PI * u, point = brushPoint(t, angle);
      let normal;
      if (i === 0 || i === rows) normal = brushFrame(t).tangent.multiplyScalar(i === 0 ? -1 : 1);
      else {
        const along = brushPoint(t + 0.0001, angle).sub(brushPoint(t - 0.0001, angle));
        const around = brushPoint(t, angle + 0.001).sub(brushPoint(t, angle - 0.001));
        normal = along.cross(around).normalize();
      }
      mesh.position.push(...point.toArray());
      mesh.normal.push(...normal.toArray());
      mesh.uv.push(...brushUV(u, t));
      mesh.joints.push(...joints);
      mesh.weights.push(1 - root, root * (1 - second), root * second * (1 - third), root * second * third);
      if (i === rows || j === sides) continue;
      const a = i * (sides + 1) + j, b = a + sides + 1;
      if (i > 0) mesh.indices.push(a, b, a + 1);
      if (i < rows - 1) mesh.indices.push(a + 1, b, b + 1);
    }
  }
  return mesh;
}
