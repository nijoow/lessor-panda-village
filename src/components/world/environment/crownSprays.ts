import * as THREE from "three";

// All coordinates are local to one crown. Attach the sprays to its actual
// faceted surface so the blossoms stay on the wood as the instance turns.
export function cherryBlossoms(body: THREE.BufferGeometry, radius: number) {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [];
  const surface = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const normal = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const sample = (angle: number, y: number) => {
    normal.set(Math.cos(angle), y, Math.sin(angle)).normalize();
    ray.set(normal.clone().multiplyScalar(radius * 3), normal.clone().negate());
    const hit = ray.intersectObject(surface, false)[0];
    if (!hit) return false;
    origin.copy(hit.point);
    right.set(normal.z, 0, -normal.x).normalize();
    up.crossVectors(normal, right);
    return true;
  };
  type Point = [number, number, number];
  type Tint = [number, number, number];
  const vertex = ([x, y, depth]: Point, color: Tint) => {
    const point = origin.clone().addScaledVector(right, x * radius)
      .addScaledVector(up, y * radius).addScaledVector(normal, depth * radius);
    positions.push(point.x, point.y, point.z);
    colors.push(...color);
    uvs.push(0.5, 0.01);
  };

  const blossom = (size: number, turn: number, shade: number) => {
    const petal: Tint = [1.18, 1.27 * shade, 1.29 * shade];
    const heart: Tint = [0.93, 0.61, 0.33];
    for (let i = 0; i < 5; i++) {
      const edge: Point[] = [];
      for (const [t, r] of [[0, 0.37], [0.20, 0.84], [0.46, 1], [0.76, 0.92], [1, 0.37]]) {
        const a = turn + (i + t) * Math.PI * 2 / 5;
        edge.push([Math.cos(a) * r * size, Math.sin(a) * r * size, 0.026 + r * size * 0.36]);
      }
      for (let j = 0; j < 4; j++) {
        vertex([0, 0, 0.013], heart);
        vertex(edge[j], petal);
        vertex(edge[j + 1], petal);
      }
    }
  };

  for (let i = 0; i < 19; i++) {
    const angle = i * 2.39996 + radius * 1.7;
    const elevation = -0.71 + (i % 7) * 0.37;
    if (!sample(angle, elevation)) continue;
    const turn = Math.sin(i * 2.7) * 2.1 - 0.94;
    blossom(0.13 + 0.035 * Math.sin(i * 1.4), turn, 0.89 + (i % 3) * 0.09);
    if (i % 3 === 0 && sample(angle + 0.18, elevation + 0.12)) blossom(0.10, turn + 0.8, 1.09);
  }
  surface.material.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}
