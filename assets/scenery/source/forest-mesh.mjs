import { CatmullRomCurve3, MathUtils, Vector3 } from "three";

const point = (x, y, z) => new Vector3(x, y, z);
const up = point(0, 1, 0);
const circle = Math.PI * 2;
const angleVector = (angle, rise = 0) => point(Math.cos(angle), rise, Math.sin(angle));
const bag = () => ({ position: [], normal: [], uv: [], color: [], index: [] });
const curve = (points) => new CatmullRomCurve3(points, false, "centripetal");
const offset = (p, direction, distance) => p.clone().addScaledVector(direction, distance);

function seeded(seed) {
  return (min = 0, max = 1) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return min + (max - min) * seed / 4294967296;
  };
}

function vertex(mesh, p, n, u, v, rgb) {
  mesh.position.push(p.x, p.y, p.z);
  mesh.normal.push(n.x, n.y, n.z);
  mesh.uv.push(u, v);
  mesh.color.push(...rgb.map(channel => Math.round(255 * MathUtils.clamp(channel, 0, 1))));
}

// Parallel-transported rings maintain bark direction through a crooked branch.
function tube(mesh, path, radii, sides, segments, phase, tint, root = false) {
  const first = mesh.position.length / 3;
  const length = path.getLength();
  const tangent = path.getTangentAt(0);
  let across = Math.abs(tangent.x) < .82 ? point(1, 0, 0) : point(0, 0, 1);
  for (let row = 0; row <= segments; row++) {
    const t = row / segments, center = path.getPointAt(t), axis = path.getTangentAt(t);
    across = across.addScaledVector(axis, -across.dot(axis)).normalize();
    const side = axis.clone().cross(across);
    const f = t * (radii.length - 1), floor = Math.min(radii.length - 2, Math.floor(f));
    const r = MathUtils.lerp(radii[floor], radii[floor + 1], f - floor);
    for (let k = 0; k <= sides; k++) {
      const u = k / sides, a = circle * u;
      const normal = across.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).normalize();
      const folded = .5 + .5 * Math.cos(a * 5 + phase + t * 3);
      const rib = 1 + .038 * Math.sin(a * 3 + phase + t * 2) + (root ? .51 * (1 - t) ** 9 : .052) * folded;
      const surface = offset(center, normal, r * rib);
      const groove = .91 + .09 * folded;
      vertex(mesh, surface, normal, u + phase, phase - t * length * .85,
        tint.map(channel => channel * groove));
      if (!k || !row) continue;
      const d = first + row * (sides + 1) + k, b = d - sides - 1;
      mesh.index.push(b - 1, b, d, b - 1, d, d - 1);
    }
  }
}

export { point as v, angleVector as heading, up, circle, bag, curve, offset, seeded, vertex, tube };
