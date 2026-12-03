import * as THREE from "three";
import { mergeBufferGeometries } from "three-stdlib";
import { BENCH_SPEC, RIVER_BENCH_SPEC } from "@/constants/world/objects";

type Part = [THREE.BufferGeometry, string];

function assemble(parts: Part[]) {
  const geometry = parts.map(([part, tint]) => {
    const surface = part.index ? part.toNonIndexed() : part;
    if (surface !== part) part.dispose();
    const colors = new Float32Array(surface.attributes.position.count * 3);
    const color = new THREE.Color(tint);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    surface.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return surface;
  });
  const merged = mergeBufferGeometries(geometry, false)!;
  geometry.forEach(part => part.dispose());
  return merged;
}

// Soft-cut board ends catch light even when the whole bench is only 60 px wide.
function board(w: number, h: number, d: number, bevel = 0.014) {
  const x = w / 2 - bevel, y = h / 2 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-x, -y);
  shape.lineTo(x, -y);
  shape.lineTo(x, y);
  shape.lineTo(-x, y);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
  }).translate(0, 0, -d / 2 + bevel);
}

export function buildBenchTimber(shared: boolean) {
  const { width, seatTop } = shared ? RIVER_BENCH_SPEC : BENCH_SPEC;
  const parts: Part[] = [];
  const legSpan = width / 2 - 0.24;
  const legH = seatTop - 0.12;
  const cedar = ["#b88250", "#c18d5d", "#b17c4d", "#bc8956"];

  for (const side of [-1, 1]) {
    const x = legSpan * side;
    for (const z of [-0.26, 0.26]) {
      parts.push([board(0.16, legH, 0.16).rotateX(Math.sign(z) * -0.12)
        .translate(x, legH / 2, z), "#77573d"]);
    }
    parts.push([board(0.19, 0.13, 0.75).translate(x, seatTop - 0.15, 0), "#8c6947"]);
  }
  parts.push([board(width - 0.4, 0.11, 0.095)
    .translate(0, seatTop - 0.24, 0.23), "#94683e"]);

  if (shared) {
    for (const { slot, footrestTop: h } of Object.values(RIVER_BENCH_SPEC.seats)) {
      const z = RIVER_BENCH_SPEC.footrestZ;
      parts.push([board(RIVER_BENCH_SPEC.footrestWidth, 0.09, RIVER_BENCH_SPEC.footrestDepth)
        .translate(slot, h - 0.045, z), cedar[1]]);
      for (const dx of [-0.43, 0.43]) {
        parts.push([board(0.135, h - 0.09, 0.18).translate(slot + dx, (h - 0.09) / 2, z), "#806044"]);
      }
    }
  } else {
    const pitch = BENCH_SPEC.depth / 4;
    for (let i = 0; i < 4; i++) {
      parts.push([board(width, 0.1, pitch - 0.014)
        .translate(0, seatTop - 0.05, (i - 1.5) * pitch), cedar[i]]);
    }
    for (const x of [-legSpan, legSpan]) {
      parts.push([board(0.13, 0.84, 0.11).rotateX(-0.13)
        .translate(x, 0.78, -0.43), "#816041"]);
    }
    for (const [i, y] of [0.85, 1.075].entries()) {
      const z = -0.35 - (y - 0.85) * 0.13;
      parts.push([board(width, 0.197, 0.105).rotateX(-0.13).translate(0, y, z), cedar[i]]);
      for (const x of [-legSpan, legSpan]) {
        parts.push([new THREE.CylinderGeometry(0.027, 0.027, 0.014, 8)
          .rotateX(Math.PI / 2 - 0.13).translate(x, y, z + 0.052), "#72543a"]);
      }
    }
  }
  return assemble(parts);
}

export function buildLanternStonework() {
  const parts: Part[] = [];
  // Profile radii are measured in XZ. Squared sections face the path.
  function tier(y: number, height: number, base: number, top: number, sides: number, tint: string) {
    const tier = new THREE.CylinderGeometry(top, base, height, sides, 1).rotateY(Math.PI / sides);
    parts.push([tier.translate(0, y + height / 2, 0), tint]);
  }
  tier(0, 0.13, 0.43, 0.46, 8, "#777b6c");
  tier(0.13, 0.35, 0.40, 0.34, 8, "#979989");
  tier(0.48, 0.17, 0.35, 0.22, 8, "#a5a394");
  tier(0.65, 0.12, 0.235, 0.215, 8, "#898e7f");
  tier(0.77, 0.94, 0.18, 0.155, 8, "#909588");
  tier(1.71, 0.11, 0.19, 0.33, 8, "#a39f8e");
  tier(1.82, 0.13, 0.35, 0.54, 4, "#9a9c8b");
  tier(1.95, 0.075, 0.54, 0.53, 4, "#aaa797");
  for (const x of [-0.245, 0.245]) {
    for (const z of [-0.245, 0.245]) {
      parts.push([new THREE.BoxGeometry(0.078, 0.41, 0.078).translate(x, 2.215, z), "#767e71"]);
    }
  }
  tier(2.41, 0.075, 0.66, 0.67, 4, "#70796e");
  tier(2.485, 0.105, 0.67, 0.42, 4, "#949986");
  tier(2.59, 0.14, 0.42, 0.16, 4, "#8a9180");
  tier(2.73, 0.065, 0.125, 0.145, 8, "#7d8579");
  tier(2.795, 0.10, 0.14, 0.055, 8, "#9da18e");
  return assemble(parts);
}

export function buildTrailSign() {
  const parts: Part[] = [
    [new THREE.CylinderGeometry(0.085, 0.12, 1.68, 8).translate(0, 0.84, -0.114), "#875f3d"],
    [new THREE.CylinderGeometry(0.15, 0.20, 0.18, 8).translate(0, 0.09, -0.114), "#898c79"],
    [board(1.78, 0.57, 0.13, 0.043).translate(0, 1.35, 0), "#bd966a"],
    [board(1.52, 0.067, 0.08).translate(0, 1.19, -0.082), "#9c754f"],
  ];
  for (const x of [-0.79, 0.79]) {
    parts.push([new THREE.CylinderGeometry(0.031, 0.031, 0.013, 8)
      .rotateX(Math.PI / 2).translate(x, 1.35, 0.066), "#74583c"]);
  }
  return assemble(parts);
}

// One split cedar post, measured around its placement centre at 0.9 m.
// The foot darkens at soil level. The last two rings lie on the sawn bevel.
export function buildFencePost() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const outline = [[-0.72,-1], [-1,-0.72], [-1,0.72], [-0.72,1],
    [0.72,1], [1,0.72], [1,-0.72], [0.72,-1]];
  const grain = ["#ad8257", "#a17b55", "#b28c62", "#b88f63",
    "#b38b60", "#a77c54", "#a68059", "#bc9368"];
  // Duplicate the vertices along the eight planed edges to keep each facet crisp.
  for (let side = 0; side < outline.length; side++) {
    const start = positions.length / 3;
    const face = new THREE.Color(grain[side]);
    const foot = new THREE.Color("#7d7453");
    const cap = new THREE.Color("#cea677");
    for (const [height, radius, slope, blend] of [
      [-0.93, 0.121, 0, 0], [-0.63, 0.12, 0, 1], [0.82, 0.115, 0.055, 1],
      [0.86, 0.092, 0.055, 0.55], [0.86, 0.063, 0.055, 1],
    ]) {
      const tint = height < 0.83 ? foot.clone().lerp(face, blend) : face.clone().lerp(cap, blend);
      for (const index of [side, (side + 1) % outline.length]) {
        const [x, z] = outline[index];
        positions.push(x * radius, height + slope * radius / 0.115 * (0.75 * x + 0.25 * z), z * radius);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
    for (let ring = 0; ring < 4; ring++) {
      const a = start + ring * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const top = positions.length / 3;
    positions.push(0, 0.86, 0);
    colors.push(cap.r, cap.g, cap.b);
    indices.push(start + 8, start + 9, top);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function buildFenceRail() {
  const rail = board(2.01, 0.147, 0.141, 0.017);
  const vertices = rail.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    vertices.setY(i, vertices.getY(i) - (1 - x * x) * 0.018);
  }
  rail.computeVertexNormals();
  const parts: Part[] = [[rail, "#b68d64"]];
  for (const x of [-0.952, 0.952]) {
    const peg = new THREE.CylinderGeometry(0.027, 0.031, 0.252, 7)
      .rotateX(Math.PI / 2).translate(x, 0.015 * Math.sign(x), 0);
    parts.push([peg, "#87694d"]);
  }
  return assemble(parts);
}
