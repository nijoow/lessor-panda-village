import * as THREE from "three";

export const BAMBOO_FORMS = ["young", "leafy", "old"] as const;
export type BambooForm = (typeof BAMBOO_FORMS)[number];

// The top of each cane bends outward. The long gaps between lower joints give
// way to crowded, finer joints in the crown. Branch indices refer to these joints.
const profiles = {
  young: {
    height: 4.0, radius: 0.068, bend: 0.83, nodes: [0.17, 0.43, 0.67, 0.86, 0.96],
    branchNodes: [2, 3, 4], azimuths: [-1.45, 0.95, 0.18], lengths: [0.92, 0.83, 0.67],
    bark: "#658467", wax: "#9fa87c", collar: "#acb392", leaf: "#638550",
  },
  leafy: {
    height: 5.3, radius: 0.109, bend: 0.51, nodes: [0.12, 0.30, 0.49, 0.67, 0.81, 0.92, 0.98],
    branchNodes: [2, 3, 4, 5, 6], azimuths: [1.57, -1.95, -0.37, 2.41, 0.21], lengths: [1.25, 1.35, 1.22, 0.96, 0.74],
    bark: "#667b48", wax: "#9caa6c", collar: "#b0ac7a", leaf: "#486f48",
  },
  old: {
    height: 6.3, radius: 0.137, bend: 0.87, nodes: [0.11, 0.25, 0.42, 0.60, 0.75, 0.87, 0.95, 0.99],
    branchNodes: [3, 4, 5, 6, 7], azimuths: [-1.04, 2.51, 0.58, -2.18, 0.16], lengths: [1.53, 1.31, 1.25, 1.07, 0.86],
    bark: "#837e50", wax: "#b0a771", collar: "#beb58b", leaf: "#607a49",
  },
};

export function bambooDimensions(height: number) {
  const form: BambooForm = height <= 4.7 ? "young" : height <= 5.7 ? "leafy" : "old";
  const heightScale = form === "young" ? 0.86 : 1;
  return { form, yScale: height * heightScale / profiles[form].height };
}

export function createBambooGeometry(form: BambooForm, lowDetail: boolean) {
  const p = profiles[form];
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const bark = new THREE.Color(p.bark), wax = new THREE.Color(p.wax);
  const collar = new THREE.Color(p.collar), leaf = new THREE.Color(p.leaf);
  const leafLight = new THREE.Color(form === "young" ? "#b0b76c" : "#a2ab64");
  const shadow = bark.clone().multiplyScalar(0.62);
  const twigColor = bark.clone().lerp(leaf, 0.45);
  const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  function vertex(point: THREE.Vector3, color: THREE.Color, tone = 1) {
    positions.push(point.x, point.y, point.z);
    colors.push(color.r * tone, color.g * tone, color.b * tone);
    return positions.length / 3 - 1;
  }
  const center = (t: number) => vec(p.bend * (0.13 * t + 0.87 * t ** 2.6), p.height * t,
    0.08 * Math.sin(t * 4.35) * t);
  const radius = (t: number) => p.radius * (1 - 0.48 * t - 0.47 * t ** 4);

  function connectRings(a: number, b: number, sides: number) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      indices.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  }
  const sides = lowDetail ? 5 : 6;
  let previous = -1;
  function caneRing(t: number, width: number, pigment: THREE.Color) {
    const axis = center(t), r = radius(t) * width, first = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = i * Math.PI * 2 / sides;
      const point = axis.clone().add(vec(Math.cos(a) * r, 0, Math.sin(a) * r * 0.95));
      vertex(point, pigment, 0.9 + 0.08 * Math.cos(a - 0.8) + 0.025 * Math.sin(a * 2));
    }
    if (previous >= 0) connectRings(previous, first, sides);
    previous = first;
  }
  caneRing(0, 1.11, shadow);
  p.nodes.forEach(t => {
    const band = 0.19 * radius(t) / p.height;
    const body = bark.clone().lerp(wax, 0.25 + 0.39 * t);
    // A pinched internode, a raised lip and a pale wax bloom just above it.
    if (!lowDetail) caneRing(t - 2 * band, 0.94, shadow.clone().lerp(body, 0.38));
    caneRing(t, 1.19, collar);
    caneRing(t + band * 1.8, 0.98, body);
  });
  caneRing(1, 0.32, twigColor);

  // Curved three-sided twigs. The same sampled points anchor the leaf petioles
  // and forks, so their bases stay on the wood even along a bent terminal.
  function twig(points: THREE.Vector3[], base: number) {
    let start = -1;
    points.forEach((point, i) => {
      const tangent = points[Math.min(i + 1, points.length - 1)].clone()
        .sub(points[Math.max(0, i - 1)]).normalize();
      const across = vec(tangent.z, 0, -tangent.x).normalize();
      const up = across.clone().cross(tangent);
      const r = base * (1 - 0.84 * i / (points.length - 1));
      const first = positions.length / 3;
      for (let j = 0; j < 3; j++) {
        const angle = Math.PI * 2 * j / 3;
        vertex(point.clone().addScaledVector(across, r * Math.cos(angle))
          .addScaledVector(up, r * Math.sin(angle)), twigColor);
      }
      if (start >= 0) connectRings(start, first, 3);
      start = first;
    });
  }

  // A short sheath, raised fold, unequal margins and a tip hanging below the
  // blade shoulder. Alternating rolls keep the blades legible from eye height.
  function blade(base: THREE.Vector3, yaw: number, length: number, roll: number, tone: number) {
    const forward = vec(Math.cos(yaw), 0, Math.sin(yaw));
    const width = length * 0.15;
    const side = vec(-forward.z * Math.cos(roll), Math.sin(roll), forward.x * Math.cos(roll));
    const c = leaf.clone().lerp(leafLight, tone);
    const first = vertex(base, c, 0.69);
    const shoulder = base.clone().addScaledVector(forward, length * 0.29);
    shoulder.y += length * 0.12;
    vertex(shoulder.clone().addScaledVector(side, -width), c, 0.76);
    vertex(shoulder.clone().add(vec(0, width * 0.38, 0)), c, 1.14);
    vertex(shoulder.clone().addScaledVector(side, width * 0.82), c, 0.91);
    if (!lowDetail) {
      const knee = base.clone().addScaledVector(forward, length * 0.73);
      knee.y -= length * (0.03 + 0.08 * tone);
      vertex(knee.clone().addScaledVector(side, -width * 0.62), c, 0.85);
      vertex(knee.clone().addScaledVector(side, width * 0.46), c);
    }
    const tip = base.clone().addScaledVector(forward, length * 0.97).addScaledVector(side, width * 0.51);
    tip.y -= length * (0.34 + 0.16 * Math.cos(2 * yaw) + 0.18 * Math.abs(roll));
    vertex(tip, c, 1.09);
    const faces = lowDetail
      ? [0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4]
      : [0, 2, 1, 0, 3, 2, 1, 2, 4, 4, 2, 5, 2, 3, 5, 4, 5, 6];
    for (const index of faces) indices.push(first + index);
  }

  p.branchNodes.forEach((node, i) => {
    const root = center(p.nodes[node]), angle = p.azimuths[i], span = p.lengths[i];
    const dir = vec(Math.cos(angle), 0, Math.sin(angle)), side = vec(-dir.z, 0, dir.x);
    const hand = i % 2 ? -1 : 1;
    const point = (t: number) => {
      const v = root.clone().addScaledVector(dir, span * t).addScaledVector(side, hand * span * 0.18 * t * t);
      v.y += span * ((1.13 + 0.13 * Math.sin(i * 1.8)) * t - (0.86 + 0.21 * Math.cos(i * 2.4)) * t * t);
      return v;
    };
    const fork = point(0.43), elbow = point(0.73), end = point(1);
    twig([root, fork, elbow, end], p.radius * (0.30 - 0.02 * i));
    const split = angle + hand * (0.81 + 0.16 * Math.cos(i * 1.5));
    const forkDir = vec(Math.cos(split), 0, Math.sin(split));
    const middle = fork.clone().addScaledVector(forkDir, span * 0.27);
    middle.y += span * 0.11;
    const twigTip = fork.clone().addScaledVector(forkDir, span * 0.56);
    twigTip.y -= span * 0.05;
    twig([fork, middle, twigTip], p.radius * 0.16);

    // The main fan and the shorter side fan occupy different planes. Bare
    // wood remains visible along the first third of every branch.
    const size = 0.31 + span * 0.29, tint = 0.12 + i * 0.085;
    blade(fork, angle - hand * 1.12, size * 0.90, 0.65 * hand, tint);
    blade(elbow, angle + hand * 0.84, size, -0.48 * hand, tint + 0.10);
    blade(elbow, angle - hand * 0.79, size * 1.19, 0.79 * hand, tint + 0.05);
    blade(end, angle + hand * 0.39, size * 0.92, 0.38 * hand, tint + 0.27);
    blade(end, angle - hand * 0.29, size * 1.04, -0.69 * hand, tint + 0.17);
    blade(middle, split + hand * 1.02, size * 0.88, -0.81 * hand, tint + 0.10);
    blade(twigTip, split - hand * 0.61, size * 0.97, 0.65 * hand, tint + 0.21);
    blade(twigTip, split + hand * 0.35, size * 0.91, -0.49 * hand, tint + 0.14);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
