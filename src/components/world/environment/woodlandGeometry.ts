import * as THREE from "three";
import { cherryBlossoms } from "./crownSprays";
import { mergeBufferGeometries } from "three-stdlib";

function combine(parts: THREE.BufferGeometry[]) {
  const merged = mergeBufferGeometries(parts, false)!;
  parts.forEach(part => part.dispose());
  return merged;
}

function branch(start: number[], end: number[], base: number, tip: number) {
  const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end);
  const direction = b.clone().sub(a);
  const beam = new THREE.CylinderGeometry(tip, base, direction.length(), 7, 1, true);
  beam.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  const mid = a.lerp(b, 0.5);
  return beam.translate(mid.x, mid.y, mid.z);
}

export function forkedTrunk(height: number, spread: number) {
  const base = -height / 2, top = height / 2;
  const stem = new THREE.CylinderGeometry(0.18, 0.31, height, 10, 4, true);
  const vertices = stem.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const t = (y - base) / height;
    const angle = Math.atan2(z, x);
    const root = (1 - t) ** 8 * (0.12 + 0.85 * Math.cos(2.5 * angle) ** 2);
    vertices.setXYZ(i, x * (1 + root) + 0.10 * t - 0.09 * Math.sin(t * Math.PI), y,
      z * (1 + root) + 0.06 * t);
  }
  stem.computeVertexNormals();
  return combine([
    stem,
    branch([0.05, top * 0.12, 0], [spread, top + 0.45, 0.15], 0.19, 0.065),
    branch([0.05, top * 0.4, 0], [-spread * 0.8, top + 0.52, 0.32], 0.16, 0.06),
    branch([0.04, top * 0.54, 0], [0.1, top + 0.68, -spread * 0.8], 0.14, 0.05),
  ]);
}

// Round the lighting across each small spray while keeping its lobed outline.
function leafClump(radius: number, detail: number) {
  const clump = new THREE.IcosahedronGeometry(radius, detail);
  const { position, normal } = clump.attributes;
  const radial = new THREE.Vector3(), smooth = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    radial.fromBufferAttribute(position, i).normalize();
    // Warp from direction so duplicated vertices stay joined across faces.
    const { x, y, z } = radial;
    const lobe = 1 + 0.11 * Math.sin(4 * x + 2 * z) * Math.cos(3 * y - z);
    position.setXYZ(i, radius * x * lobe, radius * (y * lobe + 0.08 * x), radius * z * lobe);
    smooth.fromBufferAttribute(normal, i).lerp(radial, 0.72).normalize();
    normal.setXYZ(i, smooth.x, smooth.y, smooth.z);
  }
  return clump;
}

/** One instanced draw per canopy layer, including the shoots around its outline. */
export function cedarBoughs(radius: number, height: number) {
  const parts = Array.from({ length: 7 }, (_, i) => {
    const a = i * Math.PI * 2 / 7;
    const length = radius * (0.60 + 0.12 * Math.cos(i * 3.7));
    const spray = leafClump(1, 0);
    const vertices = spray.getAttribute("position");
    for (let v = 0; v < vertices.count; v++) {
      const x = vertices.getX(v), y = vertices.getY(v), z = vertices.getZ(v);
      const distal = THREE.MathUtils.clamp((x + 1) * 0.5, 0, 1);
      // Pinched, upswept tips at the end of a broad, drooping bough.
      const bend = -0.15 * Math.sin(distal * Math.PI) - 0.085 * distal ** 2;
      vertices.setXYZ(v, length * x, height * (y * (0.42 - distal * 0.27) + bend),
        z * radius * (0.50 - distal * 0.27));
    }
    spray.computeVertexNormals();
    spray.translate(radius * 0.46, -0.12 * height + 0.17 * Math.sin(i * 2.2), 0);
    spray.rotateY(a);
    return spray;
  });
  const bud = leafClump(1, 1);
  const vertices = bud.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    const y = vertices.getY(i);
    const taper = 0.50 - 0.32 * Math.max(y, 0);
    vertices.setXYZ(i, radius * (vertices.getX(i) * taper + 0.05 * y),
      height * (0.18 + 0.62 * y), radius * vertices.getZ(i) * taper);
  }
  parts.push(bud);
  return tintLeaves(combine(parts));
}

export function cherryCrown(radius: number) {
  const clusters = [[0, 0.18, 0, 0.82], [-0.48, 0.00, 0.12, 0.62],
    [0.47, -0.16, 0.23, 0.67], [0.14, 0.08, -0.48, 0.59], [-0.12, 0.26, 0.43, 0.51]];
  const crown = combine(clusters.map(([x, y, z, size], i) => {
    const clump = leafClump(size * radius, i === 0 ? 1 : 0);
    return clump.scale(1.02, 0.79, 0.92).rotateY(i * 2.37).translate(x * radius, y * radius, z * radius);
  }));
  const sprays = cherryBlossoms(crown, radius);
  return combine([tintLeaves(crown), sprays]);
}

function tintLeaves(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const colors = [], color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const light = Math.min(1, Math.max(0, 0.52 + y * 0.21 + 0.12 * Math.sin(3.8 * x + 2.2 * z)));
    color.setRGB(0.61 + light * 0.39, 0.72 + light * 0.28, 0.60 + light * 0.35);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}
