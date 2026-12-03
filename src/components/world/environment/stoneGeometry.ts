import * as THREE from "three";

type Point = [number, number, number];
type Footprint = ReadonlyArray<readonly [number, number]>;

// The long dimension runs across the trail. Clipped ends and unequal sides
// follow the grain of a split slab, including an occasional broken corner.
const SLABS: Footprint[] = [
  [[-0.51, -0.10], [-0.34, -0.29], [0.19, -0.32], [0.49, -0.16],
    [0.45, 0.10], [0.25, 0.26], [-0.17, 0.30], [-0.46, 0.16]],
  [[-0.46, -0.19], [-0.10, -0.29], [0.31, -0.25], [0.53, -0.02],
    [0.29, 0.13], [0.23, 0.23], [-0.32, 0.27], [-0.50, 0.09]],
  [[-0.49, -0.04], [-0.23, -0.32], [0.20, -0.26], [0.44, -0.16],
    [0.48, 0.15], [0.23, 0.29], [-0.23, 0.22], [-0.44, 0.13]],
];
const OUTCROPS: Footprint[] = [
  [[-0.47, -0.12], [-0.27, -0.36], [0.12, -0.43], [0.39, -0.27],
    [0.48, 0.09], [0.20, 0.40], [-0.20, 0.36], [-0.40, 0.22]],
  [[-0.40, -0.25], [-0.13, -0.43], [0.30, -0.37], [0.44, -0.16],
    [0.43, 0.27], [0.06, 0.41], [-0.32, 0.32], [-0.46, 0.08]],
  [[-0.49, -0.02], [-0.32, -0.31], [0.02, -0.39], [0.37, -0.24],
    [0.49, 0.02], [0.24, 0.35], [-0.03, 0.43], [-0.38, 0.26]],
];

function mix(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

class StoneFaces {
  private positions: number[] = [];
  private colors: number[] = [];

  triangle(a: Point, b: Point, c: Point, color: THREE.Color) {
    this.positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.colors.push(color.r, color.g, color.b);
  }

  join(lower: Point[], upper: Point[], colorAt: (i: number) => THREE.Color) {
    lower.forEach((a, i) => {
      const j = (i + 1) % lower.length, tone = colorAt(i);
      this.triangle(a, upper[i], lower[j], tone);
      this.triangle(lower[j], upper[i], upper[j], tone);
    });
  }

  geometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
}

export function createTrailStoneGeometry(variant: number) {
  const footprint = SLABS[variant], faces = new StoneFaces();
  const ring = (scale: number, y: number, tilt = 0): Point[] => footprint.map(([x, z], i) => [
    x * scale, y + x * tilt + Math.sin(i + variant) * Math.abs(tilt) * 0.27, z * scale,
  ]);
  const soil = ring(1.08, -0.021);
  // The collar tips into the soil. A narrow chamfer catches the light above it.
  const skirt = ring(0.99, 0.002);
  const edge = ring(1, 0.013, 0.005);
  const tread = ring(0.89, 0.036, 0.010);
  faces.join(soil, skirt, () => new THREE.Color("#887755"));
  faces.join(skirt, edge, i => new THREE.Color(i % 3 ? "#958467" : "#9b8b6c"));
  faces.join(edge, tread, i => new THREE.Color(i % 4 === variant ? "#ac9c7d" : "#a29475"));
  // These broad, near-coplanar planes keep the wear subtle at walking distance.
  const center: Point = [-0.08 + 0.05 * variant, 0.037, 0.035];
  tread.forEach((p, i) => {
    const tone = new THREE.Color(["#a8997b", "#9b9475", "#ab9979"][variant]);
    faces.triangle(center, tread[(i + 1) % tread.length], p, tone.multiplyScalar(0.976 + 0.012 * (i % 3)));
  });
  return faces.geometry();
}

// One woolly patch follows the ridge down onto its shaded face. Its silhouette
// and the change of slope both remain visible from an oblique camera.
function mossMantle(faces: StoneFaces, a: Point, b: Point, core: Point, shoulder: Point, phase: number) {
  const top: Point[] = [], ridge: Point[] = [], lower: Point[] = [];
  const upperDepth = [0.035, 0.40, 0.49, 0.41, 0.62, 0.54, 0.30, 0.025];
  const lowerDepth = [0.025, 0.22, 0.34, 0.26, 0.44, 0.31, 0.17, 0.015];
  for (let i = 0; i < upperDepth.length; i++) {
    const t = 0.03 + 0.94 * i / (upperDepth.length - 1);
    const edge = mix(a, b, t);
    const up = mix(edge, core, upperDepth[i]), down = mix(edge, shoulder, lowerDepth[i]);
    up[1] += 0.003;
    down[1] += 0.003;
    edge[1] += 0.011;
    top.push(up);
    ridge.push(edge);
    lower.push(down);
  }
  const upperTone = new THREE.Color("#909b6f"), lowerTone = new THREE.Color("#7c8962");
  for (let i = 0; i < top.length - 1; i++) {
    const shade = 0.94 + 0.035 * ((i + phase) % 3);
    faces.triangle(top[i], top[i + 1], ridge[i], upperTone.clone().multiplyScalar(shade));
    faces.triangle(ridge[i], top[i + 1], ridge[i + 1], upperTone);
    faces.triangle(ridge[i], ridge[i + 1], lower[i], lowerTone);
    faces.triangle(lower[i], ridge[i + 1], lower[i + 1], lowerTone.clone().multiplyScalar(shade));
  }
}

export function createBoulderGeometry(variant: number) {
  const outline = OUTCROPS[variant], faces = new StoneFaces();
  // The squat shelf, upright block and leaning wedge each keep a wide, buried foot.
  const height = [0.51, 0.69, 0.56][variant], lean = [-0.11, 0.045, 0.14][variant];
  const fissure = [3, 7, 1][variant];
  const fissureFace = fissure + 1;
  const ring = (radius: number, rise: number, recess: number, splitAt: number): Point[] => {
    const points: Point[] = outline.map(([x, z], i) => [
      x * radius + lean * rise,
      rise * height + rise * (0.055 * Math.sin(2.1 + i * 1.3 + variant) + x * lean),
      z * radius + rise * (variant - 1) * 0.065,
    ]);
    const a = points[fissure], b = points[(fissure + 1) % points.length];
    const left = mix(a, b, splitAt - 0.038), right = mix(a, b, splitAt + 0.038);
    const notch = mix(left, right, 0.52);
    notch[0] *= 1 - recess;
    notch[2] *= 1 - recess;
    notch[1] -= recess * 0.41;
    points.splice(fissure + 1, 0, left, notch, right);
    return points;
  };
  const foot = ring(0.84, -0.10, 0.005, 0.28);
  const flank = ring(1.0, 0.27, 0.025, 0.34);
  const shoulder = ring(variant === 1 ? 0.91 : 0.84, 0.70, 0.10, 0.54);
  const crown = ring(variant === 2 ? 0.41 : 0.60, 0.93, 0.09, 0.43);
  const core: Point = [lean - 0.03, height + 0.012, variant === 0 ? -0.07 : 0.045];
  const isCrack = (i: number) => i === fissureFace || i === fissureFace + 1;
  const rockColor = (hex: string, i: number) => new THREE.Color(isCrack(i) ? "#6c7167" : hex)
    .multiplyScalar(0.94 + 0.025 * ((i + variant) % 5));
  faces.join(foot, flank, i => rockColor("#88897b", i));
  faces.join(flank, shoulder, i => rockColor(["#9b9b89", "#989c90", "#a69e8a"][variant], i));
  faces.join(shoulder, crown, i => rockColor(["#afa998", "#a9ada0", "#b6aa94"][variant], i));
  crown.forEach((point, i) => {
    const next = crown[(i + 1) % crown.length];
    faces.triangle(core, next, point, rockColor("#b4b29f", i));
    if (i === (fissure + 5) % crown.length || i === (fissure + 6) % crown.length) {
      mossMantle(faces, point, next, core, shoulder[(i + 1) % crown.length], variant);
    }
  });
  return faces.geometry();
}

// Rounded longitudinal rings give the optional quartz seam the same smooth
// curvature and continuous normals as the cobble itself.
export function createShorePebbleGeometry(striped = false) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const slices = striped ? [-0.92, -0.72, -0.43, -0.10, 0.055, 0.065, 0.255, 0.265, 0.48, 0.74, 0.93]
    : [-0.92, -0.70, -0.37, 0, 0.36, 0.69, 0.92];
  const segments = 14, base = new THREE.Color(striped ? "#829697" : "#ffffff");
  const quartz = new THREE.Color("#dfd4b9");
  function vertex(t: number, angle: number) {
    const radius = Math.sqrt(Math.max(0, 1 - t * t));
    const y = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    const baseRise = 0.19 + 0.014 * t;
    positions.push(t * 0.49 + 0.088 * z + 0.036 * y,
      baseRise + y * (y > 0 ? 0.26 : 0.19) * (1 - 0.13 * t),
      z * (0.37 - 0.045 * t) + 0.035 * t * t);
    const tint = striped && t >= 0.065 && t <= 0.255 ? quartz : base;
    const light = 0.82 + (y + 1) * 0.085;
    colors.push(tint.r * light, tint.g * light, tint.b * light);
  }
  vertex(-1, 0);
  slices.forEach((t, row) => {
    for (let i = 0; i < segments; i++) {
      vertex(t, i * Math.PI * 2 / segments);
      const a = 1 + row * segments + i, b = 1 + row * segments + (i + 1) % segments;
      if (row === 0) indices.push(0, b, a);
      if (row < slices.length - 1) indices.push(a, b, a + segments, b, b + segments, a + segments);
      else indices.push(a, b, 1 + slices.length * segments);
    }
  });
  vertex(1, 0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
