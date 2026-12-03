import { MathUtils } from "three";
import { bag, circle, curve, heading, offset, seeded, tube, up, v, vertex } from "./forest-mesh.mjs";

// A broad, low-forking tree and a taller tree with pendant outer flower shoots.
// Each limb specifies a socket on the leader, its elbow and its outer wrist.
const trees = {
  CloudCherry: {
    seed: 1063,
    spine: [[0,-.08,0],[-.10,.37,.02],[-.03,.81,-.06],[.21,1.34,-.13],
      [.14,1.87,-.09],[.39,2.41,-.03],[.33,3.02,-.17],[.65,3.48,-.14],[.93,3.71,-.25]],
    limbs: [
      [.22, [-.40,1.54,.13], [-1.48,2.55,.55]],
      [.32, [.48,1.68,.47], [.91,2.63,1.12]],
      [.39, [-.28,2.02,-.55], [-.76,2.98,-1.21]],
      [.46, [.80,2.26,-.26], [1.52,2.95,-.54]],
      [.55, [-.14,2.66,.38], [-.66,3.16,.93]],
      [.69, [.13,3.20,-.64], [.02,3.57,-1.07]],
      [.76, [.81,3.26,.47], [1.18,3.61,.67]],
    ],
  },
  CascadeCherry: {
    seed: 5339,
    spine: [[0,-.08,0],[.10,.34,.07],[.09,.92,.13],[-.19,1.43,.02],[-.36,2.07,.07],
      [-.18,2.69,-.13],[-.27,3.22,-.20],[-.02,3.82,-.26],[-.19,4.13,-.37]],
    limbs: [
      [.28, [.26,1.83,.17], [.95,2.87,.73]],
      [.39, [-.63,2.22,.20], [-1.12,3.05,.35]],
      [.47, [-.53,2.63,-.47], [-.74,3.39,-.98]],
      [.54, [.12,2.88,-.34], [.83,3.46,-.77]],
      [.63, [-.10,3.18,.37], [.11,3.77,.86]],
      [.75, [-.68,3.66,.03], [-.98,3.95,-.15]],
    ],
  },
};

const bark = [1, .95, .94];
const newWood = [.91, .81, .78];

// Each terminal is a cambered surface bent along the living twig. Its painted
// tips, side spurs and flowers occupy the same UVs at both detail levels.
export function floweringSpray(mesh, twig, bank, breadth, tile, tint, distant) {
  const first = mesh.position.length / 3;
  const rows = distant ? 2 : 4;
  const columns = distant ? 1 : 2;
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const center = twig.getPointAt(t), tangent = twig.getTangentAt(t);
    const across = tangent.clone().cross(up).normalize().applyAxisAngle(tangent, bank + .17 * t);
    const face = across.clone().cross(tangent).normalize();
    for (let col = 0; col <= columns; col++) {
      const s = col / columns, lateral = 2 * s - 1;
      const depth = -.18 * breadth * lateral ** 2 * Math.sin(Math.PI * t);
      const p = offset(center, across, breadth * lateral).addScaledVector(face, depth);
      const n = face.clone().addScaledVector(across, .22 * lateral).normalize();
      vertex(mesh, p, n, ((tile % 2) + .008 + s * .984) / 2,
        (Math.floor(tile / 2) + .008 + (1 - t) * .984) / 2, tint);
      if (!row || !col) continue;
      const d = first + row * (columns + 1) + col, b = d - columns - 1;
      mesh.index.push(b - 1, b, d, b - 1, d, d - 1);
    }
  }
}

// A cupped corolla sits in front of its spray on a separate flower stalk.
// The painted fifth petal, anthers and notched edges follow the petal ring.
export function blossom(mesh, center, axis, size, phase, tint) {
  const across = axis.clone().cross(up).normalize().applyAxisAngle(axis, phase);
  const side = axis.clone().cross(across);
  const first = mesh.position.length / 3;
  vertex(mesh, center, axis, .75, .75, tint);
  for (let k = 0; k < 10; k++) {
    const a = k * circle / 10, x = Math.cos(a), y = Math.sin(a);
    const radial = across.clone().multiplyScalar(x).addScaledVector(side, y);
    const lip = offset(center, radial, size).addScaledVector(axis, size * (k % 2 ? .34 : .16));
    vertex(mesh, lip, axis.clone().addScaledVector(radial, -.27).normalize(),
      .75 + .247 * x, .75 - .247 * y, tint);
    mesh.index.push(first, first + k + 1, first + (k + 1) % 10 + 1);
  }
}

export function modelCherry(form, distant = false) {
  const spec = trees[form], random = seeded(spec.seed), cascade = form === "CascadeCherry";
  const wood = bag(), flowers = bag();
  const spine = curve(spec.spine.map(p => v(...p)));
  tube(wood, spine, [.35,.26,.22,.192,.15,.115,.092,.055,.011], distant ? 9 : 19, distant ? 10 : 25, .32, bark, true);
  for (let i = 0; i < 6; i++) {
    const a = i * circle / 6 + random(-.30,.28);
    const reach = random(.48,.72);
    const root = curve([offset(spine.getPointAt(.076), heading(a), .10),
      heading(a + .09).multiplyScalar(reach * .45).setY(.087),
      heading(a + .17).multiplyScalar(reach * .77).setY(.015),
      heading(a + .36).multiplyScalar(reach).setY(-.055)]);
    tube(wood, root, [.10,.094,.045,.012], distant ? 5 : 8, distant ? 3 : 6, random(), bark);
  }

  function decorate(bough, direction, crown) {
    const lateralCount = crown ? 4 : 5;
    for (let i = 0; i < lateralCount; i++) {
      const t = .27 + i * (.71 / (lateralCount - 1));
      const base = bough.getPointAt(t), sign = i % 2 ? -1 : 1;
      const a = direction + (i === lateralCount - 1 ? random(-.3,.24) : sign * random(.69,1.5));
      const length = random(.49,.78) * (cascade ? .83 : 1);
      const rise = random(.32,.70) * (crown ? .78 : 1);
      const elbow = offset(base, heading(a - sign * .21), length * .47); elbow.y += rise * .68;
      const tip = offset(base, heading(a + sign * .10), length); tip.y += rise;
      const branch = curve([base, elbow, tip]);
      tube(wood, branch, [.041,.030,.014,.004], distant ? 4 : 6, distant ? 2 : 5, random(), newWood);
      for (let j = 0; j < 4; j++) {
        const start = branch.getPointAt([.23,.49,.72,.96][j]);
        const turn = j === 3 ? random(-.31,.34) : (j % 2 ? -1 : 1) * random(.72,1.44);
        const angle = a + turn, reach = random(.65,.98) * (cascade ? .83 : 1);
        // Drooping ends make the mature, upright form's lower rim legible.
        const pendant = cascade && !crown && (i + j) % 3 !== 0;
        const height = pendant ? random(-.89,-.42) : random(-.24,.52) + (crown ? .13 : 0);
        const wrist = offset(start, heading(angle - sign * .13), reach * .48);
        wrist.y += height * .33 + (pendant ? .19 : .12);
        const end = offset(start, heading(angle), reach);
        end.y += height;
        const twig = curve([start, wrist, end]);
        const bank = sign * random(.31,1.30);
        const width = reach * random(.43,.57);
        const warmth = MathUtils.clamp(.40 * (start.y - 2.5) + random(-.25,.43), 0, 1);
        const tile = warmth > .66 ? 1 : warmth < .18 ? 2 : 0;
        const value = random(.82,1.0);
        const tint = [value, value * (.91 + .09 * warmth), value * (.94 + .06 * warmth)];
        floweringSpray(flowers, twig, bank, width, tile, tint, distant);

        // Consume the same sequence for both LODs so the outer branches agree.
        const attach = twig.getPointAt(random(.60,.89));
        const axis = heading(angle + random(-1.7,1.7), random(.46,1.38)).normalize();
        const radius = random(.063,.098), phase = random(0,circle);
        if (!distant) {
          tube(wood, twig, [.013,.008,.002], 4, 3, .26, newWood);
          const cup = offset(attach, axis, .034);
          const pedicel = curve([attach, attach.clone().lerp(cup, .6), cup]);
          tube(wood, pedicel, [.005,.0025], 3, 1, .2, newWood);
          blossom(flowers, cup, axis, radius, phase, tint);
        }
      }
    }
  }

  for (const [socket, mid, end] of spec.limbs) {
    const base = spine.getPointAt(socket), elbow = v(...mid), tip = v(...end);
    const angle = Math.atan2(tip.z - base.z, tip.x - base.x);
    const shoulder = base.clone().lerp(elbow, .42);
    shoulder.y -= .09;
    const wrist = elbow.clone().lerp(tip,.53).addScaledVector(heading(angle + Math.PI / 2),random(-.15,.15));
    wrist.y += .11;
    const bough = curve([base, shoulder, elbow, wrist, tip]);
    const radius = .15 * (1.22 - socket * .70);
    tube(wood,bough,[radius * 1.19,radius,radius * .75,radius * .47,.035,.009],distant ? 7 : 11,distant ? 6 : 12,random(),bark);
    decorate(bough, angle, false);
  }
  const crown = curve([spine.getPointAt(.74), spine.getPointAt(.86), spine.getPointAt(1)]);
  decorate(crown, cascade ? -1.57 : -.35, true);
  return { Wood: wood, Foliage: flowers };
}
