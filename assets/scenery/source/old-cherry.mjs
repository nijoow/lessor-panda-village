import { bag, circle, curve, heading, offset, seeded, tube, up, v, vertex } from "./forest-mesh.mjs";
import { cherryFlowerAtlas, corolla } from "./forest-surfaces.mjs";
import { floweringSpray, blossom } from "./village-cherry.mjs";

// The forks are individually posed. The north leader climbs, while the two
// lowest arms carry their flower tips back down outside the shade of the crown.
const trunk = [
  [0, -0.08, 0],
  [0.03, 0.4, -0.07],
  [-0.16, 1.02, -0.13],
  [-0.28, 1.55, -0.02],
  [-0.46, 1.99, 0.12],
  [-0.46, 2.59, 0.17],
  [-0.22, 3.19, 0.01],
  [-0.39, 3.8, -0.04],
  [-0.74, 4.16, 0.13],
  [-1.06, 4.42, 0.1],
];
const limbs = [
  [0.31, [0.3, 1.97, -0.28], [1.16, 2.4, -0.55], [2.12, 2.62, -0.75], [2.86, 3.15, -0.91], 0.32],
  [0.38, [-0.89, 2.19, 0.2], [-1.58, 2.47, 0.82], [-2.34, 2.45, 1.08], [-2.95, 2.93, 1.37], 0.3],
  [0.51, [-0.32, 2.85, -0.47], [-0.48, 3.1, -1.22], [-0.88, 3.52, -2.1], [-1.21, 3.97, -2.58], 0.25],
  [0.57, [0.31, 3.09, 0.54], [0.94, 3.13, 1.24], [1.3, 3.58, 1.76], [1.84, 3.74, 2.12], 0.24],
  [0.63, [-0.74, 3.36, -0.11], [-1.46, 3.45, -0.62], [-1.88, 3.91, -0.99], [-2.24, 4.19, -1.25], 0.2],
  [0.72, [0.1, 3.72, -0.15], [0.68, 4.03, -0.63], [1.4, 4.33, -0.89], [1.73, 4.74, -1.14], 0.19],
  [0.8, [-0.65, 4.06, 0.45], [-0.86, 4.3, 1.03], [-1.08, 4.63, 1.35], [-1.5, 4.85, 1.58], 0.16],
  [0.91, [-0.91, 4.43, -0.33], [-0.77, 4.76, -0.6], [-0.91, 4.99, -0.72], [-0.82, 5.33, -0.79], 0.13],
];
const greyBark = [0.96, 0.81, 0.75],
  youngBark = [0.93, 0.76, 0.73];
const colours = [
  [0.97, 0.81, 0.84],
  [1, 0.9, 0.9],
  [1, 0.98, 0.96],
  [1, 0.92, 0.91],
];

// Bent boughs carry dense double-blossom clusters among the lighter five-petal
// sprays. The unrolled petals tile all the way around each irregular cluster.
export function landmarkFlowerAtlas() {
  const pattern = [],
    random = seeded(1978);
  const palettes = [
    ["#c98990", "#e6a7ac", "#f4bdc0", "#ffdad7", "#fff0df"],
    ["#d29c98", "#ebb4ae", "#f8cdc4", "#ffdfd2", "#fff3dd"],
    ["#bb8493", "#d79da8", "#edb5bd", "#f7cace", "#fce1d8"],
  ];
  for (let row = 0; row < 7; row++)
    for (let col = 0; col < 7; col++) {
      const x = ((col + (row % 2) * 0.45) * 256) / 7 + random(-6, 6);
      const y = (row * 256) / 7 + random(-6, 6);
      pattern.push(
        corolla(
          x,
          y,
          random(21, 29),
          random(-180, 180),
          palettes[Math.floor(random(0, 3))],
          random(0.74, 0.99),
        ),
      );
    }
  const tile =
    '<defs><g id="pom">' +
    pattern.join("") +
    '</g><clipPath id="tile"><rect width="256" height="256"/></clipPath></defs>';
  const repeated = [];
  for (const x of [-256, 0, 256])
    for (const y of [-256, 0, 256])
      repeated.push('<use href="#pom" xlink:href="#pom" x="' + x + '" y="' + y + '"/>');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="768" height="512">' +
    cherryFlowerAtlas() +
    '<g transform="translate(512)">' +
    tile +
    '<g clip-path="url(#tile)">' +
    repeated.join("") +
    "</g></g></svg>"
  );
}

function cluster(mesh, center, bearing, radius, shade) {
  const first = mesh.position.length / 3,
    sides = 8;
  const across = heading(bearing),
    forward = heading(bearing + Math.PI / 2);
  const profile = [
    [-0.39, 0.88],
    [0.19, 1],
    [0.6, 0.71],
  ];
  const bottom = center.clone().addScaledVector(up, -0.7 * radius);
  vertex(mesh, bottom, v(0, -1, 0), 0.833, 0.02, shade);
  for (let row = 0; row < profile.length; row++) {
    for (let k = 0; k <= sides; k++) {
      const u = k / sides,
        angle = u * circle + row * 0.22;
      const radial = across
        .clone()
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(forward, 0.76 * Math.sin(angle));
      const scallop = 1 + 0.13 * Math.sin(3 * angle + bearing) + 0.07 * Math.cos(5 * angle - row);
      const normal = radial
        .clone()
        .setY(profile[row][0] * 1.6 + 0.12)
        .normalize();
      const p = offset(center, radial, radius * profile[row][1] * scallop);
      p.y += radius * (profile[row][0] + 0.1 * Math.sin(2 * angle + bearing));
      vertex(mesh, p, normal, 0.668 + 0.331 * u, 0.1 + row * 0.15, shade);
      if (!k) continue;
      const d = first + 1 + row * (sides + 1) + k;
      if (row === 0) mesh.index.push(first, d - 1, d);
      else {
        const b = d - sides - 1;
        mesh.index.push(b - 1, d, b, b - 1, d - 1, d);
      }
    }
  }
  const top = mesh.position.length / 3;
  vertex(mesh, center.clone().addScaledVector(up, 0.77 * radius), up, 0.833, 0.48, shade);
  for (let k = 0; k < sides; k++) mesh.index.push(top - sides - 1 + k, top, top - sides + k);
}

function pruningScar(mesh, center, axis, radius) {
  // A recessed end-grain disc with a raised, elliptical collar of live bark.
  const across = axis.clone().cross(up).normalize();
  const side = axis.clone().cross(across);
  const first = mesh.position.length / 3;
  const radial = [0, 0.22, 0.37, 0.6, 0.66, 0.79, 0.9, 1];
  const height = [0.03, 0.035, 0.03, 0.042, 0.06, 0.15, 0.13, 0];
  const rings = [
    [0.34, 0.27, 0.24],
    [0.62, 0.48, 0.36],
    [0.38, 0.29, 0.25],
    [0.73, 0.57, 0.43],
    [0.44, 0.32, 0.28],
    [0.79, 0.6, 0.49],
    [0.9, 0.75, 0.63],
    [0.72, 0.62, 0.58],
  ];
  for (let row = 0; row < radial.length; row++) {
    for (let k = 0; k <= 18; k++) {
      const a = (k * circle) / 18,
        direction = across
          .clone()
          .multiplyScalar(Math.cos(a))
          .addScaledVector(side, 0.81 * Math.sin(a));
      const p = offset(center, direction, radial[row] * radius).addScaledVector(axis, radius * height[row]);
      vertex(
        mesh,
        p,
        axis,
        0.23 + 0.15 * Math.cos(a) * radial[row],
        0.37 + 0.14 * Math.sin(a) * radial[row],
        rings[row],
      );
      if (row && k) {
        const d = first + row * 19 + k;
        mesh.index.push(d - 20, d, d - 19);
        if (row > 1) mesh.index.push(d - 20, d - 1, d);
      }
    }
  }
}

export function oldCherry() {
  const wood = bag(),
    flowers = bag(),
    pompons = bag(),
    random = seeded(99173);
  const bloomRandom = seeded(71136);
  const spine = curve(trunk.map((p) => v(...p)));
  tube(
    wood,
    spine,
    [0.74, 0.54, 0.47, 0.44, 0.425, 0.34, 0.28, 0.2, 0.12, 0.025],
    22,
    28,
    0.43,
    greyBark,
    true,
  );
  // Spreading buttresses gradually emerge from the lower trunk and return below grade.
  for (let i = 0; i < 8; i++) {
    const a = (i * circle) / 8 + random(-0.24, 0.24),
      axis = heading(a);
    const root = curve([
      offset(spine.getPointAt(0.145), axis, 0.2),
      offset(v(0.03, 0.22, -0.07), heading(a + 0.06), 0.52),
      heading(a + 0.13)
        .multiplyScalar(random(0.71, 0.87))
        .setY(0.085),
      heading(a + random(0.12, 0.3))
        .multiplyScalar(random(0.98, 1.31))
        .setY(-0.075),
    ]);
    tube(wood, root, [0.25, 0.245, 0.148, 0.076, 0.01], 10, 7, random(), greyBark);
  }
  for (const [socket, direction, size] of [
    [0.34, 1.44, 0.2],
    [0.59, -2.62, 0.115],
  ]) {
    const attach = spine.getPointAt(socket),
      axis = heading(direction, 0.6).normalize();
    const end = offset(attach, axis, 0.63),
      joint = end.clone().addScaledVector(axis, -0.1);
    tube(
      wood,
      curve([attach, offset(attach, axis, 0.27), joint, end]),
      [size * 1.9, size * 1.35, size],
      13,
      5,
      0.18,
      greyBark,
    );
    pruningScar(wood, end, axis, size * 1.05);
  }

  for (const [index, [socket, p1, p2, p3, p4, radius]] of limbs.entries()) {
    const bough = curve([spine.getPointAt(socket), ...[p1, p2, p3, p4].map((p) => v(...p))]);
    tube(
      wood,
      bough,
      [radius * 1.3, radius, radius * 0.81, radius * 0.63, radius * 0.34, 0.028],
      10,
      11,
      random(),
      greyBark,
    );
    const start = bough.getPointAt(0),
      tip = bough.getPointAt(1);
    const angle = Math.atan2(tip.z - start.z, tip.x - start.x);
    for (let j = 0; j < 6; j++) {
      const socket = bough.getPointAt(0.28 + (0.71 * j) / 5);
      const sign = j % 2 ? -1 : 1;
      const turn = angle + (j === 5 ? random(-0.23, 0.23) : sign * random(0.7, 1.35));
      const reach = random(0.76, 1.38) * (index < 3 ? 1.05 : 0.85);
      const rise = random(0.48, 0.92);
      const knee = offset(socket, heading(turn - sign * 0.21), reach * 0.54);
      knee.y += rise * 0.79;
      const wrist = offset(socket, heading(turn), reach);
      wrist.y += rise;
      const limb = curve([socket, knee, wrist]);
      tube(wood, limb, [0.086, 0.059, 0.037, 0.015], 6, 6, random(), youngBark);
      for (let k = 0; k < 5; k++) {
        const spur = limb.getPointAt(0.23 + (0.76 * k) / 4);
        const side = k % 2 ? -1 : 1;
        const aim = turn + (k === 4 ? random(-0.22, 0.22) : side * random(0.52, 1.42));
        const reach = random(0.43, 0.81),
          sag = (index < 2 && j > 2) || (j === 5 && k > 2);
        const crown = offset(spur, heading(aim), reach * 0.53);
        crown.y += random(0.14, 0.34);
        const tip = offset(spur, heading(aim + side * 0.13), reach);
        tip.y += sag ? random(-0.22, 0.06) : random(0.08, 0.44);
        const shoot = curve([spur, crown, tip]);
        tube(wood, shoot, [0.026, 0.015, 0.006], 4, 2, random(), youngBark);
        if (k === (j + index) % 5 || (j % 2 === 0 && k === (j + index + 2) % 5)) {
          const center = shoot.getPointAt(bloomRandom(0.66, 0.89));
          center.y += 0.11;
          const radius = bloomRandom(0.43, 0.65);
          const shade = colours[index < 2 ? 0 : (k + j) % 4];
          cluster(pompons, center, aim, radius, shade);
        }
        // Each flowering spray has its own stalk, bent surface and open spaces
        // between its umbels. Uneven pendant stems break the rim of the crown.
        for (let l = 0; l < 3; l++) {
          const origins = [0.12, 0.54, 0.94],
            base = shoot.getPointAt(origins[l]);
          const turn = aim + (l === 2 ? random(-0.25, 0.24) : (l ? 1 : -1) * random(0.7, 1.25));
          const axis = heading(turn),
            reach = random(0.68, 1.0);
          const fall = sag && l !== 0 ? random(-0.52, -0.1) : random(0.06, 0.62);
          const bend = offset(base, axis, reach * 0.46);
          bend.y += fall * 0.24 + 0.09;
          const end = offset(base, heading(turn + 0.15 * side), reach);
          end.y += fall;
          const spray = curve([base, bend, end]);
          const tile = base.y > 4.93 && random() > 0.32 ? 1 : random() < 0.3 ? 2 : 0;
          const shade = colours[tile === 2 ? 0 : tile === 1 ? 2 : random() > 0.45 ? 1 : 3];
          floweringSpray(flowers, spray, random(-1.32, 1.32), random(0.36, 0.54), tile, shade, true);
          if (l === 2 || (k % 3 === 0 && l === 0)) {
            const attach = spray.getPointAt(0.83);
            const normal = heading(turn + random(-1.64, 1.64), random(-0.78, 1.12)).normalize();
            blossom(flowers, attach, normal, random(0.085, 0.126), random(0, circle), shade);
          }
        }
      }
    }
  }
  for (let i = 0; i < flowers.uv.length; i += 2) flowers.uv[i] *= 2 / 3;
  const start = flowers.position.length / 3;
  for (const key of ["position", "normal", "uv", "color"])
    for (const value of pompons[key]) flowers[key].push(value);
  for (const index of pompons.index) flowers.index.push(start + index);
  return { Wood: wood, Flowers: flowers };
}
