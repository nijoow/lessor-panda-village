import * as T from "three";
import { mergeBufferGeometries } from "three-stdlib";

export type Point = [number, number, number];
export const tau = Math.PI * 2;

export function surface(vertices: Point[], indices: number[]) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices.flat(), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// All baked parts share one vertex-coloured material and one draw per model.
export class Model {
  private parts: T.BufferGeometry[] = [];

  add(geometry: T.BufferGeometry, tint: string, x = 0, y = 0, z = 0) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (part !== geometry) geometry.dispose();
    part.deleteAttribute("uv");
    const positions = part.getAttribute("position");
    const colors = new Float32Array(positions.count * 3);
    const color = new T.Color(tint);
    part.computeBoundingBox();
    const bounds = part.boundingBox!;
    for (let i = 0; i < positions.count; i++) {
      const h = (positions.getY(i) - bounds.min.y) / (bounds.max.y - bounds.min.y || 1);
      const value = 0.84 + 0.16 * h;
      colors.set([color.r * value, color.g * value, color.b * value], i * 3);
    }
    part.setAttribute("color", new T.BufferAttribute(colors, 3));
    this.parts.push(part.translate(x, y, z));
  }

  beam(a: Point, b: Point, bottom: number, top: number, tint: string, sides = 7) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    const axis = end.clone().sub(start);
    const g = new T.CylinderGeometry(top, bottom, axis.length(), sides);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize()));
    const mid = start.lerp(end, 0.5);
    this.add(g, tint, mid.x, mid.y, mid.z);
  }

  finish() {
    const merged = mergeBufferGeometries(this.parts, false)!;
    for (const g of this.parts) g.dispose();
    this.parts.length = 0;
    merged.computeBoundingSphere();
    return merged;
  }
}

// A bevelled rectangular board with flat faces and narrow chamfers.
export function board(w: number, h: number, d: number, b = 0.025) {
  const x = w / 2 - b,
    y = h / 2 - b;
  const outline = new T.Shape();
  outline.moveTo(-x, -y);
  outline.lineTo(x, -y);
  outline.lineTo(x, y);
  outline.lineTo(-x, y);
  outline.closePath();
  return new T.ExtrudeGeometry(outline, {
    depth: d - 2 * b,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 1,
    steps: 1,
  }).translate(0, 0, -d / 2 + b);
}

export function cord(points: Point[], radius: number, divisions = 12) {
  return new T.TubeGeometry(
    new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
    divisions,
    radius,
    5,
    false,
  );
}
