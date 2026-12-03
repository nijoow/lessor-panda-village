import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry,
  Euler, Matrix4, Quaternion, TubeGeometry, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Model-space positions on the visitor GLB, facing +Z.
export function buildVisitorSatchelGeometry(compact = false) {
  const path = new CatmullRomCurve3([
    new Vector3(-0.12, 1.10, -0.426), new Vector3(0.09, 1.14, -0.419),
    new Vector3(0.28, 1.23, -0.328), new Vector3(0.41, 1.29, -0.16),
    new Vector3(0.424, 1.29, 0.046), new Vector3(0.38, 1.23, 0.176),
    new Vector3(0.22, 1.13, 0.327), new Vector3(0.02, 1.03, 0.392),
    new Vector3(-0.18, 0.94, 0.373), new Vector3(-0.34, 0.86, 0.301),
    new Vector3(-0.455, 0.83, 0.195), new Vector3(-0.531, 0.85, 0.078),
    new Vector3(-0.54, 0.90, -0.098), new Vector3(-0.49, 0.96, -0.23),
  ]);
  const bag = new Matrix4().compose(
    new Vector3(-0.353, 0.94, -0.349),
    new Quaternion().setFromEuler(new Euler(0.31, 0.53, 0.06)),
    new Vector3(0.90, 0.91, 0.92),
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
  const strap = new TubeGeometry(path, segments, 0.046, sides);
  const vertex = new Vector3();
  const outward = new Vector3();
  for (let ring = 0; ring <= segments; ring++) {
    const center = path.getPointAt(ring / segments);
    const tangent = path.getTangentAt(ring / segments);
    outward.set(center.x, 0, center.z - 0.18);
    outward.addScaledVector(tangent, -outward.dot(tangent)).normalize();
    for (let edge = 0; edge <= sides; edge++) {
      const i = ring * (sides + 1) + edge;
      vertex.fromBufferAttribute(strap.attributes.position, i).sub(center);
      vertex.addScaledVector(outward, -0.72 * vertex.dot(outward)).add(center);
      strap.attributes.position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }
  }
  strap.computeVertexNormals();
  add(strap, "#426d66");
  const corners = compact ? 1 : 2;
  add(new RoundedBoxGeometry(0.62, 0.46, 0.23, corners, 0.085).applyMatrix4(bag), "#416b61");
  add(new RoundedBoxGeometry(0.61, 0.25, 0.065, corners, 0.031).translate(0, 0.076, -0.11).applyMatrix4(bag), "#8aa590");
  add(new CylinderGeometry(0.041, 0.041, 0.019, compact ? 6 : 12).rotateX(Math.PI / 2).translate(0, 0.035, -0.151).applyMatrix4(bag), "#d9af62");
  return mergeGeometries(parts)!;
}
