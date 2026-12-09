import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry,
  Euler, Matrix4, Quaternion, TubeGeometry, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Chest section of the cross-body strap, just below the kerchief.
export const visitorChestWebbing = [
  new Vector3(0.217, 1.015, 0.358), new Vector3(0.116, 0.954, 0.386),
  new Vector3(0.014, 0.901, 0.395), new Vector3(-0.086, 0.853, 0.389),
  new Vector3(-0.209, 0.818, 0.359), new Vector3(-0.279, 0.800, 0.333),
  new Vector3(-0.344, 0.791, 0.292),
];

// Model-space positions on the visitor GLB, facing +Z.
export function buildVisitorSatchelGeometry(compact = false) {
  const path = new CatmullRomCurve3([
    new Vector3(-0.162, 1.028, -0.418), new Vector3(0.094, 1.067, -0.426),
    new Vector3(0.274, 1.154, -0.368), new Vector3(0.409, 1.216, -0.217),
    new Vector3(0.429, 1.247, -0.033), new Vector3(0.401, 1.219, 0.152),
    new Vector3(0.332, 1.115, 0.281), ...visitorChestWebbing,
    new Vector3(-0.47, 0.785, 0.172), new Vector3(-0.544, 0.812, -0.009),
    new Vector3(-0.466, 0.890, -0.255), new Vector3(-0.296, 0.982, -0.371),
  ]);
  const bag = new Matrix4().compose(
    new Vector3(-0.353, 0.886, -0.349),
    new Quaternion().setFromEuler(new Euler(0.31, 0.53, 0.06)),
    new Vector3(0.82, 0.82, 0.84),
  );
  const parts: BufferGeometry[] = [];
  function add(geometry: BufferGeometry, hex: string) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    const color = new Color(hex);
    const colors = new Float32Array(part.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    part.setAttribute("color", new BufferAttribute(colors, 3));
    parts.push(part);
  }
  // Flatten the webbing against the torso while keeping its rounded edges.
  const segments = compact ? 18 : 44;
  const sides = compact ? 4 : 8;
  const strap = new TubeGeometry(path, segments, 0.030, sides);
  const vertex = new Vector3();
  const outward = new Vector3();
  for (let ring = 0; ring <= segments; ring++) {
    const center = path.getPointAt(ring / segments);
    const tangent = path.getTangentAt(ring / segments);
    outward.set(center.x, 0, center.z + 0.018);
    outward.addScaledVector(tangent, -outward.dot(tangent)).normalize();
    for (let edge = 0; edge <= sides; edge++) {
      const i = ring * (sides + 1) + edge;
      vertex.fromBufferAttribute(strap.attributes.position, i).sub(center);
      vertex.addScaledVector(outward, -0.72 * vertex.dot(outward)).add(center);
      strap.attributes.position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }
  }
  strap.computeVertexNormals();
  add(strap, "#526d60");
  const corners = compact ? 1 : 2;
  add(new RoundedBoxGeometry(0.62, 0.46, 0.23, corners, 0.085).applyMatrix4(bag), "#416b61");
  add(new RoundedBoxGeometry(0.61, 0.25, 0.065, corners, 0.031).translate(0, 0.076, -0.11).applyMatrix4(bag), "#8aa590");
  add(new CylinderGeometry(0.041, 0.041, 0.019, compact ? 6 : 12).rotateX(Math.PI / 2).translate(0, 0.035, -0.151).applyMatrix4(bag), "#d9af62");
  return mergeGeometries(parts)!;
}
