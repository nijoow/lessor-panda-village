import * as THREE from "three";

export type GroundCoverKind = "meadow" | "sedge" | "understory" | "litter";

interface Blade {
  angle: number;
  reach: number;
  height: number;
  width: number;
}

const silhouettes: Record<GroundCoverKind, { root: string; tip: string; blades: Blade[] }> = {
  // A spreading rosette leaves the visitor's feet visible along the path.
  meadow: { root: "#52643c", tip: "#c4c975", blades: [
    { angle: 0.1, reach: 0.47, height: 0.24, width: 0.045 },
    { angle: 1.6, reach: 0.39, height: 0.32, width: 0.048 },
    { angle: 2.6, reach: 0.50, height: 0.20, width: 0.053 },
    { angle: 4.0, reach: 0.39, height: 0.30, width: 0.043 },
    { angle: 5.2, reach: 0.33, height: 0.21, width: 0.047 },
  ]},
  // All blades bend downstream (+Z before rotating to the river tangent).
  sedge: { root: "#405e50", tip: "#a6b986", blades: [
    { angle: -0.82, reach: 0.45, height: 0.60, width: 0.052 },
    { angle: -0.28, reach: 0.55, height: 0.96, width: 0.047 },
    { angle: 0.28, reach: 0.66, height: 0.78, width: 0.061 },
    { angle: 0.85, reach: 0.45, height: 0.52, width: 0.049 },
  ]},
  // Wide arching leaves capture the broken light under bamboo.
  understory: { root: "#405742", tip: "#99af85", blades: [
    { angle: 0.4, reach: 0.58, height: 0.32, width: 0.11 },
    { angle: 2.1, reach: 0.61, height: 0.42, width: 0.105 },
    { angle: 3.6, reach: 0.47, height: 0.29, width: 0.125 },
    { angle: 5.3, reach: 0.44, height: 0.35, width: 0.092 },
  ]},
  litter: { root: "#90865c", tip: "#c8b682", blades: [
    { angle: 0.25, reach: 0.49, height: 0.022, width: 0.052 },
    { angle: 2.4, reach: 0.36, height: 0.032, width: 0.039 },
  ]},
};

// Two cross-sections give each blade a curved spine, a wide middle and a taper.
export function createGroundCoverGeometry(kind: GroundCoverKind) {
  const { root, tip, blades } = silhouettes[kind];
  const dark = new THREE.Color(root), light = new THREE.Color(tip);
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  blades.forEach(({ angle, reach, height, width }, i) => {
    const dx = Math.sin(angle), dz = Math.cos(angle);
    const x = 0.06 * Math.sin(i * 4.4), z = 0.075 * Math.cos(i * 2.7);
    const first = positions.length / 3;
    const put = (t: number, side: number, spread: number) => {
      const offset = spread * side * width;
      const distance = reach * t * t;
      const twist = Math.sin(i * 1.9 + angle) * t * 0.85;
      const acrossX = Math.cos(angle + twist), acrossZ = -Math.sin(angle + twist);
      const rise = Math.sin(Math.PI * t * (kind === "sedge" ? 0.57 : 0.78));
      positions.push(x + dx * distance + acrossX * offset,
        height * rise + offset * (0.24 + twist), z + dz * distance + acrossZ * offset);
      const color = dark.clone().lerp(light, t * (0.82 + (i % 3) * 0.08));
      color.multiplyScalar(1 + side * 0.095 * Math.sin(Math.PI * t));
      colors.push(color.r, color.g, color.b);
    };
    put(0, 0, 0);
    put(0.37, -1, 0.83); put(0.37, 1, 0.83);
    put(0.70, -1, 1); put(0.70, 1, 1);
    put(1, 0, 0);
    for (const j of [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]) indices.push(first + j);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
