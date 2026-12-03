import * as THREE from "three";

/** 모서리를 흐트러뜨린 바위 — 정다면체 티를 없앤다 */
export const createRockGeometry = (seed = 0, detail = 1) => {
  const geom = new THREE.DodecahedronGeometry(0.5, detail);
  const pos = geom.attributes.position;
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // 좌표 기반 결정적 흔들림 — 같은 정점은 같은 값이라 면이 갈라지지 않는다
    const n = Math.sin(x * 12.9 + y * 78.2 + z * 37.7 + seed) * 43758.5453;
    // River pebbles have worn shoulders; larger outcrops retain chipped faces.
    const jitter = 1 + (n - Math.floor(n) - 0.5) * (detail === 0 ? 0.14 : 0.30);
    pos.setXYZ(i, x * jitter + y * 0.14, y * jitter * 0.81, z * jitter);
    const vein = Math.exp(-Math.abs(y + 0.07 - x * 0.25 + Math.sin(z * 7 + seed) * 0.025) * 28);
    const tone = 0.64 + y * 0.22 + vein * 0.22;
    const moss = detail > 0 ? THREE.MathUtils.smoothstep(y + Math.sin(x * 8 + z * 6 + seed) * 0.13, 0.12, 0.44) : 0;
    colors.push(tone * (0.97 - moss * 0.17), tone, tone * (0.93 - moss * 0.23));
  }
  geom.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
};

/** A shallow five-petal cup with a recessed heart and upturned rims. */
export const createFlowerHeadGeometry = () => {
  const positions: number[] = [], indices: number[] = [];
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5, dx = Math.cos(angle), dz = Math.sin(angle);
    const first = positions.length / 3;
    const tilt = 0.015 * Math.cos(i * 2.3);
    for (const [reach, width, rise] of [
      [0.006, 0, 0.002], [0.105, -0.065, 0.038], [0.109, 0, 0.015], [0.105, 0.065, 0.038],
      [0.168, -0.044, 0.051], [0.180, 0.008, 0.046], [0.160, 0.056, 0.058],
    ]) {
      positions.push(dx * reach - dz * width, rise + tilt * reach / 0.18, dz * reach + dx * width);
    }
    for (const index of [0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 5, 4, 2, 6, 5, 2, 3, 6]) {
      indices.push(first + index);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
};
