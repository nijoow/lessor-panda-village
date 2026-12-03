import { MathUtils } from "three";
import { bag, up, circle, curve, heading as angleVector, offset, seeded, tube, v as point, vertex } from "./forest-mesh.mjs";

// Branches are composed against the trunk, from the first low fork to the leader.
// Each entry gives its attachment along the spine and its destination in metres.
const profiles = {
  Spreading: {
    seed: 1483, spread: 1, lift: 1,
    spine: [[0, -.065, 0], [-.07, .41, .025], [.025, 1.03, .09], [.11, 1.62, .015],
      [-.08, 2.26, -.10], [.02, 2.87, -.18], [-.31, 3.48, -.10], [-.17, 3.95, -.28]],
    limbs: [[.27, -1.43, 2.71, .30], [.35, 1.16, 2.98, .77], [.42, .57, 3.07, -1.23],
      [.48, -.58, 3.21, 1.13], [.57, -.95, 3.48, -.83], [.64, 1.05, 3.53, -.13],
      [.79, .28, 3.87, .49]],
  },
  Upright: {
    seed: 2320, spread: .85, lift: 1.09,
    spine: [[0, -.065, 0], [.04, .53, -.01], [-.10, 1.24, -.04], [-.23, 1.94, .08],
      [-.09, 2.55, .14], [.19, 3.16, -.02], [.42, 3.64, -.17], [.37, 4.02, -.31]],
    limbs: [[.34, .86, 2.75, -.95], [.39, -.99, 3.04, .75], [.51, -.89, 3.50, -.67],
      [.54, .87, 3.36, .65], [.67, -.20, 3.68, .93], [.75, .94, 3.76, -.35]],
  },
};

// A lamina has a central crease, camber, an asymmetric outline and a downturned tip.
// The two halves share their midrib and present an actual edge in profile.
function leaf(mesh, base, forward, tilt, length, halfWidth, tile, tint, curl, distant) {
  const lateral = forward.clone().cross(up).normalize().applyAxisAngle(forward, tilt);
  const face = lateral.clone().cross(forward).normalize();
  const first = mesh.position.length / 3;
  const uv = (x, t) => [((tile % 2) + .04 + .92 * x) / 2, (Math.floor(tile / 2) + .04 + .92 * (1 - t)) / 2];
  function add(t, side, width) {
    const camber = Math.sin(t * Math.PI);
    const p = offset(base, forward, length * t);
    p.addScaledVector(lateral, halfWidth * (side * width + curl * t * t));
    p.addScaledVector(face, length * (.13 * camber - .09 * t * t - .11 * Math.abs(side) * camber));
    const n = face.clone().addScaledVector(lateral, side * .22)
      .addScaledVector(forward, .22 * t).normalize();
    const [u, v] = uv(.5 + side * width * .49, t);
    vertex(mesh, p, n, u, v, tint);
  }
  if (distant) {
    // The same painted silhouette fits two triangles at walking distance.
    for (const [t, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) add(t, side, 1);
    mesh.index.push(first, first + 1, first + 3, first, first + 3, first + 2);
    return;
  }
  add(0, 0, 0);
  for (const [t, w] of [[.26, 1], [.62, 1]]) {
    add(t + .035, -1, w * .96); add(t, 0, 0); add(t - .025, 1, w);
  }
  add(1, 0, 0);
  for (const index of [0, 2, 1, 0, 3, 2, 1, 2, 5, 1, 5, 4, 2, 3, 6, 2, 6, 5, 4, 5, 7, 5, 6, 7])
    mesh.index.push(first + index);
}

export function modelZelkova(form, distant = false) {
  const profile = profiles[form], random = seeded(profile.seed);
  const wood = bag(), leaves = bag();
  const spine = curve(profile.spine.map(p => point(...p)));
  const bark = [1, .96, .91], smallWood = [.75, .79, .66], newWood = [.78, .90, .63];
  tube(wood, spine, [.34, .255, .23, .196, .158, .118, .071, .018], distant ? 10 : 22, distant ? 12 : 26, .18, bark, true);

  for (let i = 0; i < 7; i++) {
    const a = circle * i / 7 + random(-.28, .28), reach = random(.52, .86);
    const root = curve([point(Math.cos(a) * .14, random(.20, .35), Math.sin(a) * .14),
      angleVector(a, 0).multiplyScalar(.31).setY(.078),
      angleVector(a + .18, 0).multiplyScalar(reach * .78).setY(-.008),
      angleVector(a + .30, 0).multiplyScalar(reach).setY(-.060)]);
    tube(wood, root, [.13, .095, .040, .009], distant ? 5 : 9, distant ? 3 : 6, random(), bark);
  }

  function shoot(base, direction, size, pitch, droop) {
    const angle = direction + random(-.16, .16), reach = size * profile.spread;
    const tip = offset(base, angleVector(angle, pitch - droop), reach);
    const mid = offset(base, angleVector(angle - .15, pitch + .23), reach * .50);
    const twig = curve([base, mid, tip]);
    const phase = random();
    if (!distant) tube(wood, twig, [.016 * size, .009, .002], 4, 3, phase, newWood);
    const count = Math.round(10 + size * 6);
    const sprayTint = random(.90, 1.04);
    const light = MathUtils.clamp(.23 + .32 * (tip.y - 2.5) + .12 * Math.hypot(tip.x, tip.z) + random(-.18, .18), 0, 1);
    const family = light > .82 ? 2 : light < .37 ? 0 : 1;
    const bank = random(-.46, .46);
    for (let i = 0; i <= count; i++) {
      const t = .10 + .89 * i / count;
      const sign = i % 2 ? -1 : 1;
      const angleLeaf = angle + sign * random(.55, 1.47) * (1.12 - .37 * t);
      const forward = angleVector(angleLeaf, pitch * .49 - droop * t * 1.1 + random(-.72, .42)).normalize();
      const tint = random(.84, 1.04) * sprayTint;
      const length = size * random(.33, .47) * (.87 + .24 * Math.sin(t * Math.PI));
      const tile = random() < .75 ? family : Math.floor(random(0, 4));
      leaf(leaves, twig.getPointAt(t), forward, bank + sign * random(.17, 1.0),
        length, length * random(.32, .42), tile, [tint, tint * .985, tint * .96], random(-.34, .34), distant);
    }
  }

  // Alternate laterals up each bough. Their terminal sprays fan in several
  // planes, leaving clear windows below the canopy and between major forks.
  function foliageOnBough(bough, angle, inner = false) {
    for (let i = 0; i < 5; i++) {
      const t = .40 + i * .137 + random(-.03, .03), base = bough.getPointAt(t);
      const sign = i % 2 ? -1 : 1;
      const heading = angle + sign * (i === 4 ? .19 : random(.68, 1.52));
      const length = random(.55, .83) * profile.spread;
      const rise = random(.36, .76) * profile.lift + (inner ? .12 : 0);
      const end = offset(base, angleVector(heading, rise), length);
      const bend = offset(base, angleVector(heading + .20 * sign, rise + .14), length * .54);
      const lateral = curve([base, bend, end]);
      tube(wood, lateral, [.042, .027, .010], distant ? 4 : 6, distant ? 2 : 4, random(), smallWood);
      for (const [j, at] of [.34, .64, .94].entries()) {
        const turn = j === 2 ? random(-.40, .40) : (j ? -1 : 1) * random(.71, 1.55);
        const pendant = !inner && (i + j) % 3 === 1;
        shoot(lateral.getPointAt(at), heading + turn, random(.70, .98),
          random(.05, .86), pendant ? random(.49, .96) : random(.04, .32));
      }
    }
  }
  for (const [t, x, y, z] of profile.limbs) {
    const start = spine.getPointAt(t), end = point(x, y, z);
    const heading = Math.atan2(z - start.z, x - start.x), side = angleVector(heading + Math.PI / 2, 0);
    const elbow = start.clone().lerp(end, .34).addScaledVector(side, random(-.20, .20));
    elbow.y -= .14;
    const wrist = start.clone().lerp(end, .72).addScaledVector(side, random(-.18, .18));
    wrist.y += .04;
    const bough = curve([start, elbow, wrist, end]);
    const r = .159 * (1.16 - t * .65);
    tube(wood, bough, [r * 1.16, r * .83, r * .58, r * .35, .016], distant ? 6 : 11, distant ? 5 : 9, random(), bark);
    foliageOnBough(bough, heading);
  }
  const leader = curve([spine.getPointAt(.78), spine.getPointAt(.87), spine.getPointAt(.95), spine.getPointAt(1)]);
  foliageOnBough(leader, form === "Spreading" ? -2.5 : -1.25, true);
  return { Wood: wood, Foliage: leaves };
}
