import * as THREE from 'three';
import { mergeBufferGeometries } from 'three-stdlib';
import { WORKSHOP_PROPS, WORKSHOP_ROOM } from '@/constants/world/workshop';

export type Vec3 = [number, number, number];

export const ROOM_HALF_W = WORKSHOP_ROOM.width / 2;
export const ROOM_HALF_D = WORKSHOP_ROOM.depth / 2;
export const BACK_WALL_Z = -ROOM_HALF_D;
export const WALL_HEIGHT = 3.36;
export const WALL_THICKNESS = 0.24;

export const WINDOW_CENTER_X = WORKSHOP_PROPS.petals.x;
export const WINDOW_OPENING_W = 2.08;
export const WINDOW_OPENING_H = 1.42;
export const WINDOW_CENTER_Y = 2.05;
export const WINDOW_SILL_Y = 1.32;

export const TABLE_TOP_Y = 0.98;
export const TABLE_POS: Vec3 = [WORKSHOP_PROPS.boat.x, 0, WORKSHOP_PROPS.boat.z];
export const LAMP_SHADE_POS: Vec3 = [TABLE_POS[0] - 0.64, TABLE_TOP_Y + 0.56, TABLE_POS[2] - 0.34];

export const CHAIR_POS: Vec3 = [WORKSHOP_PROPS.sketch.x, 0, WORKSHOP_PROPS.sketch.z];
export const CHAIR_YAW = -0.34;

export const DOOR_X = WORKSHOP_ROOM.door.x;
export const RUG_CENTER: [number, number] = [-0.25, 0.42];
export const RUG_TOP_Y = 0.018;

export interface AddOptions {
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  shadeBottom?: number;
}

export const createSurface = (vertices: Vec3[], indices: number[]): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices.flat(), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

export const createBoard = (
  w: number,
  h: number,
  d: number,
  bevel = 0.02,
  bevelSegments = 1,
): THREE.BufferGeometry => {
  const b = Math.min(bevel, w * 0.4, h * 0.4, d * 0.4);
  const hx = Math.max(0.001, w / 2 - b);
  const hy = Math.max(0.001, h / 2 - b);
  const shape = new THREE.Shape();
  shape.moveTo(-hx, -hy);
  shape.lineTo(hx, -hy);
  shape.lineTo(hx, hy);
  shape.lineTo(-hx, hy);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, d - 2 * b),
    bevelSize: b,
    bevelThickness: b,
    bevelSegments,
    steps: 1,
  }).translate(0, 0, -d / 2 + b);
};

export const createCord = (
  points: Vec3[],
  radius: number,
  divisions = 12,
  radialSegments = 6,
  closed = false,
): THREE.BufferGeometry =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    divisions,
    radius,
    radialSegments,
    closed,
  );

export const createLathe = (
  profile: [number, number][],
  segments = 14,
): THREE.BufferGeometry =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)),
    segments,
  );

export const createPolygonExtrude = (
  points: [number, number][],
  depth: number,
  bevel = 0.012,
): THREE.BufferGeometry => {
  const shape = new THREE.Shape();
  points.forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  const b = Math.min(bevel, depth * 0.4);
  return new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - 2 * b),
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 1,
    steps: 1,
  }).translate(0, 0, -depth / 2 + b);
};

/**
 * Merges procedural parts into a single vertex-colored BufferGeometry so each
 * material class renders in one WebGL draw call.
 */
export class WorkshopModel {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, tint: string, options: AddOptions = {}): this {
    const { position, rotation, scale, shadeBottom = 0.86 } = options;
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (part !== geometry) geometry.dispose();
    part.deleteAttribute('uv');

    if (scale) part.scale(scale[0], scale[1], scale[2]);
    if (rotation) {
      if (rotation[0]) part.rotateX(rotation[0]);
      if (rotation[1]) part.rotateY(rotation[1]);
      if (rotation[2]) part.rotateZ(rotation[2]);
    }
    if (position) part.translate(position[0], position[1], position[2]);

    if (!part.getAttribute('normal')) {
      part.computeVertexNormals();
    }

    const positions = part.getAttribute('position');
    const colors = new Float32Array(positions.count * 3);
    const color = new THREE.Color(tint);
    part.computeBoundingBox();
    const bounds = part.boundingBox!;
    const spanY = bounds.max.y - bounds.min.y || 1;
    const shadeSpan = 1 - shadeBottom;

    for (let i = 0; i < positions.count; i++) {
      const h = (positions.getY(i) - bounds.min.y) / spanY;
      const value = shadeBottom + shadeSpan * h;
      colors[i * 3] = color.r * value;
      colors[i * 3 + 1] = color.g * value;
      colors[i * 3 + 2] = color.b * value;
    }
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(part);
    return this;
  }

  box(
    size: Vec3,
    tint: string,
    position: Vec3,
    rotation?: Vec3,
    bevel = 0,
    shadeBottom = 0.86,
  ): this {
    const geom =
      bevel > 0
        ? createBoard(size[0], size[1], size[2], bevel)
        : new THREE.BoxGeometry(size[0], size[1], size[2]);
    return this.add(geom, tint, { position, rotation, shadeBottom });
  }

  beam(
    a: Vec3,
    b: Vec3,
    bottomRadius: number,
    topRadius: number,
    tint: string,
    sides = 8,
    shadeBottom = 0.86,
  ): this {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const axis = end.clone().sub(start);
    const length = axis.length();
    if (length < 1e-5) return this;
    const geom = new THREE.CylinderGeometry(topRadius, bottomRadius, length, sides);
    geom.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()),
    );
    const mid = start.add(end).multiplyScalar(0.5);
    return this.add(geom, tint, { position: [mid.x, mid.y, mid.z], shadeBottom });
  }

  finish(): THREE.BufferGeometry {
    const merged = mergeBufferGeometries(this.parts, false);
    if (!merged) {
      throw new Error('WorkshopModel: failed to merge geometries');
    }
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    merged.computeBoundingSphere();
    return merged;
  }
}
