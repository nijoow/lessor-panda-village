import { BufferGeometry, Color, Float32BufferAttribute } from "three";

export type WildflowerKind = "daisies" | "violets";

const palette = {
  root: "#536647", stalk: "#819058", vein: "#9ca66a", leaf: "#748652",
  shadow: "#d4beb6", ivory: "#fff0d7", pearl: "#fff8e3", pollen: "#d5a44d",
  ochre: "#a87740", calyx: "#74697c", lilac: "#ae8cba", lavender: "#d3b5cf",
};
type Tone = keyof typeof palette;
const pigments = Object.fromEntries(Object.entries(palette).map(([key, value]) =>
  [key, new Color(value)])) as Record<Tone, Color>;

// Each patch is one mesh. Folded petals, stems and buds share the same draw call.
export function buildWildflowers(kind: WildflowerKind) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  function point(x: number, y: number, z: number, tone: Tone) {
    positions.push(x, y, z);
    const { r, g, b } = pigments[tone];
    colors.push(r, g, b);
    return positions.length / 3 - 1;
  }
  function ring(x: number, y: number, z: number, radius: number, sides: number, tone: Tone) {
    const first = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const theta = i * Math.PI * 2 / sides;
      point(x + Math.cos(theta) * radius, y, z + Math.sin(theta) * radius, tone);
    }
    return first;
  }
  function join(a: number, b: number, sides: number) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      indices.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  }
  function stem(x: number, z: number, dx: number, dz: number, h: number) {
    const base = ring(x, 0.006, z, 0.012, 4, "root");
    const bend = ring(x + dx * 0.3, h * 0.53, z + dz * 0.3, 0.010, 4, "stalk");
    const end = ring(x + dx, h, z + dz, 0.007, 4, "vein");
    join(base, bend, 4);
    join(bend, end, 4);
  }
  function leaf(x: number, z: number, y: number, angle: number, length: number, width: number) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const base = point(x, y, z, "root");
    const mx = x + c * length * 0.54, mz = z + s * length * 0.54;
    const a = point(mx - s * width, y + 0.061, mz + c * width, "leaf");
    const rib = point(mx, y + 0.083, mz, "vein");
    const b = point(mx + s * width, y + 0.057, mz - c * width, "leaf");
    const tip = point(x + c * length, y + 0.10, z + s * length, "vein");
    indices.push(base, a, rib, base, rib, b, a, tip, rib, rib, tip, b);
  }
  // The open head tilts as a whole, including the raised pollen disk.
  function daisy(x: number, y: number, z: number, size: number, phase: number) {
    const vertex = (dx: number, dy: number, dz: number, tone: Tone) =>
      point(x + dx * size, y + size * (dy - dx * 0.24 + dz * 0.19), z + dz * size, tone);
    const heart = vertex(0, 0.029, 0, "pollen");
    const segments = 9;
    const disk: number[] = [];
    for (let i = 0; i < segments; i++) {
      const a = phase + i * Math.PI * 2 / segments, c = Math.cos(a), s = Math.sin(a);
      const p = (reach: number, width: number, height: number, tint: Tone) =>
        vertex(c * reach - s * width, height, s * reach + c * width, tint);
      disk.push(p(0.035, 0, 0.012, "ochre"));
      const inner = p(0.026, 0, 0.01, "shadow");
      const left = p(0.093, 0.032, 0.029, "ivory");
      const right = p(0.093, -0.032, 0.024, "ivory");
      const reach = 0.135 + 0.013 * Math.cos(i * 4);
      const outer = p(reach, 0.013, 0.019, "pearl");
      const corner = p(reach * 0.96, -0.015, 0.013, "ivory");
      indices.push(inner, left, right, left, outer, right, outer, corner, right);
    }
    for (let i = 0; i < segments; i++)
      indices.push(heart, disk[(i + 1) % segments], disk[i]);
  }
  function bud(x: number, y: number, z: number, radius: number, height: number, tip: Tone) {
    const bottom = ring(x, y, z, radius * 0.44, 5, "root");
    const widest = ring(x, y + 0.45 * height, z, radius, 5, tip === "ivory" ? "stalk" : "lilac");
    join(bottom, widest, 5);
    const top = point(x + 0.006, y + height, z, tip);
    for (let j = 0; j < 5; j++) indices.push(widest + j, top, widest + (j + 1) % 5);
  }
  function plume(x: number, z: number, h: number, lean: number, tiers: number) {
    stem(x, z, lean, 0.036, h);
    for (let i = 0; i < tiers; i++) {
      const t = 0.51 + i * 0.42 / tiers;
      const a = i * 2.42, size = 1 - i / tiers * 0.42;
      const cx = x + lean * (t - 0.35) / 0.65, cz = z + 0.036 * t;
      const base = point(cx, h * t, cz, "calyx");
      const petal = (out: number, side: number, up: number, tone: Tone) =>
        point(cx + size * (out * Math.cos(a) - side * Math.sin(a)), h * t + up * size,
          cz + size * (out * Math.sin(a) + side * Math.cos(a)), tone);
      const lip = petal(0.091, 0, 0.030, "lavender");
      const cheek = petal(0.052, -0.035, 0.026, "lilac");
      const hood = petal(0.045, 0.003, 0.078, "lavender");
      const throat = petal(0.053, 0.032, 0.034, "lilac");
      indices.push(base, cheek, hood, base, hood, throat, cheek, lip, hood, hood, lip, throat);
    }
    bud(x + lean, h - 0.015, z + 0.036, 0.025, 0.058, "lavender");
  }
  const daisyPatch = kind === "daisies";
  for (let i = 0; i < 6; i++)
    leaf(0, 0, 0.012, i * 2.38, 0.15 + 0.073 * (i % 3), daisyPatch ? 0.035 : 0.058);
  if (daisyPatch) {
    stem(0, 0, -0.075, 0.026, 0.34);
    daisy(-0.075, 0.34, 0.026, 1.02, 0.2);
    stem(0.10, 0.035, 0.088, 0.067, 0.235);
    daisy(0.188, 0.235, 0.102, 0.73, 0.43);
    stem(0.02, -0.065, 0.06, -0.08, 0.24);
    bud(0.08, 0.24, -0.145, 0.029, 0.049, "ivory");
  } else {
    plume(-0.052, -0.018, 0.47, -0.045, 7);
    plume(0.105, 0.08, 0.32, 0.063, 5);
  }
  const g = new BufferGeometry();
  g.setIndex(indices);
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}
