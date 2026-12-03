import { bag, curve, heading, offset, seeded, tube, v, vertex } from "./forest-mesh.mjs";

const tau = Math.PI * 2;
// Mount height, reach, number of first-order boughs, outward droop, whorl azimuth.
// The hanging tree is broad through its shoulders; the lighter spruce keeps a
// long exposed leader and a few narrower upper tiers.
const forms = {
  SpireCedar: {
    seed: 2026, height: 5.52, bark: [.83, .80, .79], lean: [.16, -.12],
    color: [.86, .98, 1.0], width: .48, tipLift: .15,
    tiers: [[1.35, 1.38, 6, .25, .15], [1.93, 1.57, 7, .33, .67], [2.52, 1.30, 6, .33, .38],
    [3.05, 1.22, 6, .37, .98], [3.61, .94, 5, .40, .35], [4.08, .71, 5, .44, .88],
    [4.51, .50, 4, .38, .11], [4.91, .28, 3, .27, .57]],
  },
  SkirtCedar: {
    seed: 847, height: 4.93, bark: [.97, .85, .73], lean: [-.17, .09],
    color: [1.0, .98, .84], width: .49, tipLift: .015,
    tiers: [[1.57, 1.83, 7, .39, .57], [2.28, 1.76, 7, .46, .89], [2.96, 1.55, 6, .48, .27],
    [3.49, 1.12, 6, .50, .86], [3.99, .83, 5, .53, .26], [4.43, .44, 4, .50, .60]],
  },
};
const f = n => Number(n.toFixed(2));
const point2 = p => f(p.x) + ' ' + f(p.y);
const pg = (x, y) => ({ x, y });
const pos = (p, dx, dy, t = 1) => pg(p.x + t * dx, p.y + t * dy);
const path = (d, fill) => '<path d="' + d + '" fill="' + fill + '"/>';

// An entire twig is painted, including the silhouette, rather than floating
// needles on a filled triangle. Scaly leaves overlap into brush-sized shapes;
// the intervening cuts survive texture minification on the far model.
export function cedarNeedleAtlas() {
  const rand = seeded(4159);
  const strokes = [];
  function blade(root, dx, dy, width, tint) {
    const length = Math.hypot(dx, dy), nx = -dy / length, ny = dx / length;
    const shoulder = pos(pos(root, dx, dy, .45), nx, ny, width);
    const belly = pos(pos(root, dx, dy, .52), nx, ny, -width * .82);
    const tip = pos(root, dx, dy);
    strokes.push(path('M' + point2(root) + 'Q' + point2(shoulder) + ' ' + point2(tip) + 'Q' + point2(belly) + ' ' + point2(root) + 'Z', tint));
  }
  function frond(start, end, width, side, altitude) {
    const dx = end.x - start.x, dy = end.y - start.y, dist = Math.hypot(dx, dy);
    const nx = -dy / dist, ny = dx / dist;
    const spineAt = t => pos(pos(start, dx, dy, t), nx, ny, side * Math.sin(t * Math.PI) * dist * .08);
    const light = ['#729064', '#77986b', '#839e70', '#91ac76', '#a6b982'];
    const shade = ['#426951', '#50785b', '#597e5f', '#648962', '#77976d'];
    blade(start, dx, dy, width * .67, shade[2]);
    for (let i = 0; i < 9; i++) {
      for (const wing of [-1, 1]) {
        const t = .02 + i * .101 + (wing === 1 ? .032 : 0);
        const root = spineAt(t);
        const s = (1 - t * .61) * rand(.92, 1.06);
        const aim = spineAt(Math.min(1, t + .18 + .09 * (1 - t)));
        const flare = wing * width * s * (1 - .22 * t);
        aim.x += nx * flare; aim.y += ny * flare;
        const palette = wing * side > 0 ? light : shade;
        const tone = Math.min(4, Math.floor(.60 + t * 2.20 + altitude * .66 + rand(0, .72)));
        blade(root, aim.x - root.x, aim.y - root.y, width * (.49 - .19 * t), palette[tone]);
        if ((i + wing + 9) % 3 === 1) {
          const middle = pos(root, aim.x - root.x, aim.y - root.y, .45);
          blade(middle, (aim.x - middle.x) * .88, (aim.y - middle.y) * .88, width * .055, palette[Math.min(4, tone + 1)]);
        }
      }
    }
    const bud = spineAt(.83);
    blade(bud, end.x - bud.x, end.y - bud.y, width * .26, light[3]);
  }
  const base = pg(128, 251), tip = pg(130, 4);
  blade(base, tip.x - base.x, tip.y - base.y, 5.5, '#69734d');
  const arms = [];
  for (let i = 0; i < 10; i++) {
    for (const side of [-1, 1]) {
      const t = .014 + i * .090 + (side === 1 ? .028 : 0);
      const reach = 104 * (.74 + .28 * Math.sin((t + .07) * Math.PI)) * (1 - t ** 1.35);
      const mid = pg(base.x + 2 * Math.sin(t * 3), base.y - 243 * t);
      arms.push([mid, pg(mid.x + side * reach * rand(.96, 1.05), mid.y - 46 * (1 - t * .50) - 20 * t), 20 * (1 - .37 * t), side, t]);
    }
  }
  for (const args of arms) frond(...args);
  // Overlapping short upper leaflets clothe the axis and mute the repeating
  // fishbone seam, while preserving the pointed outline of each outside frond.
  for (let i = 0; i < 6; i++) {
    const t = .12 + i * .14, s = i % 2 === 0 ? -1 : 1;
    const base = pg(128 + 2 * Math.sin(t * 3), 249 - 243 * t);
    frond(base, pg(base.x + s * 29 * (1 - t * .55), base.y - 47 * (1 - t * .4)), 8 * (1 - t * .32), s, t);
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">' + strokes.join('') + '</svg>';
}

// Both LODs use the same UV projection along the rib. The inclined wings roll
// down around a real ridge. The tapered end curves back toward the light.
function spray(mesh, center, azimuth, halfWidth, bank, shade, tint, distant, branchlet = false) {
  const side = heading(azimuth + Math.PI / 2);
  const tangent = heading(azimuth);
  const droop = halfWidth * (.32 + Math.abs(bank) * .16);
  const rows = distant ? [[.40, 1]] : branchlet ? [[.25, 1], [.63, .95]] : [[.19, 1], [.55, 1], [.80, .68]];
  const first = mesh.position.length / 3;
  function add(t, signed) {
    const point = offset(center.getPointAt(t), side, signed * halfWidth);
    const derivative = center.getTangentAt(t);
    point.y += signed * halfWidth * bank - Math.abs(signed) * droop;
    const normal = v(0, 1, 0).addScaledVector(side, signed * .45 - bank)
      .addScaledVector(tangent, -derivative.y).normalize();
    const light = (.60 + .41 * t + Math.max(0, signed * bank) * .10) * shade;
    vertex(mesh, point, normal, .5 + signed * .49, .983 - t * .966, tint.map(c => Math.min(1, c * light)));
  }
  add(0, 0);
  for (const [t, envelope] of rows) {
    for (const wing of [-1, 0, 1]) add(t, wing * envelope);
  }
  const tip = mesh.position.length / 3;
  add(1, 0);
  mesh.index.push(first, first + 2, first + 1, first, first + 3, first + 2);
  for (let row = 0; row < rows.length - 1; row++) {
    for (let wing = 0; wing < 2; wing++) {
      const a = first + 1 + row * 3 + wing, b = a + 1, c = a + 3, d = c + 1;
      mesh.index.push(a, b, c, b, d, c);
    }
  }
  mesh.index.push(tip - 3, tip - 2, tip, tip - 2, tip - 1, tip);
}

export function modelConifer(form, distant = false) {
  const shape = forms[form], random = seeded(shape.seed), wood = bag(), foliage = bag();
  const h = shape.height, [leanX, leanZ] = shape.lean;
  const spine = curve([v(0, -.07, 0), v(-.025, .46, .012), v(leanX * .48, h * .34, -leanZ * .12),
  v(leanX * .32, h * .63, leanZ * .65), v(leanX * .95, h * .82, leanZ * .73), v(leanX, h - .08, leanZ)]);
  tube(wood, spine, [.24, .164, .134, .105, .071, .042, .017, .003], distant ? 6 : 14, distant ? 6 : 18, .38, shape.bark, true);
  if (!distant) for (let i = 0; i < 5; i++) {
    const a = tau * i / 5 + .18 * Math.sin(i * 5), p = heading(a);
    const root = curve([offset(v(0, .25, 0), p, .085), offset(v(0, .09, 0), p, .19),
    offset(v(0, 0, 0), p, .33), offset(v(0, -.055, 0), heading(a + .21), .51 + .06 * Math.sin(i))]);
    tube(wood, root, [.105, .079, .036, .005], 6, 4, a, shape.bark);
  }
  for (const [tierIndex, [height, radius, count, sag, phase]] of shape.tiers.entries()) {
    for (let i = 0; i < count; i++) {
      const a = phase + i * tau / count + random(-.15, .15);
      const length = radius * random(.88, 1.12), deflection = random(-.19, .19);
      const mount = spine.getPointAt((height + .07 + random(-.11, .11)) / h);
      const endLift = random(-.11, .16) + shape.tipLift;
      const rib = curve([
        mount,
        offset(mount, heading(a - deflection * .55, -sag * .43), length * .35),
        offset(mount, heading(a + deflection * .21, -sag * .77), length * .68),
        offset(mount, heading(a + deflection, -sag * .68 + endLift), length),
      ]);
      const barkRadius = .013 + length * .037;
      if (!distant) tube(wood, rib, [barkRadius, barkRadius * .66, .014, .003], 5, 3, .29 * i, shape.bark);
      const bank = random(-.32, .32), ambient = random(.88, 1.04) * (.83 + .21 * height / h);
      const broad = length * shape.width * random(.92, 1.08);
      const skin = curve([0, .29, .63, 1].map(t => {
        const crown = rib.getPointAt(t);
        crown.y += length * .15 * Math.sin(t * Math.PI);
        return crown;
      }));
      spray(foliage, skin, a, broad, bank, ambient, shape.color, distant);
      // A second, more vertical plume fills the inside shoulder of the bough.
      // It starts on the wood, stands proud of its sleeping side shoots, and
      // breaks up the horizontal banding between neighbouring tiers.
      const wing = i % 2 === 0 ? -1 : 1, inner = skin.getPointAt(.10);
      const yaw = a + wing * random(.20, .65), extent = length * random(.56, .78);
      const brush = curve([inner, offset(inner, heading(yaw - wing * .14, .67), extent * .43),
        offset(inner, heading(yaw, .35), extent * .78), offset(inner, heading(yaw + .10 * wing, .21), extent)]);
      spray(foliage, brush, yaw, Math.max(.11, extent * .56), bank + wing * .57, ambient * 1.06, shape.color, distant);
      const pairs = length > 1.05 ? 3 : 2;
      for (let j = 0; j < pairs * 2 + 1; j++) {
        const side = j % 2 === 0 ? -1 : 1;
        const t = j === pairs * 2 ? .76 : .16 + Math.floor(j / 2) * (.51 / pairs) + random(0, .07);
        const reach = length * random(.33, .48) * (1 - .24 * t);
        const dir = a + side * random(.48, 1.02) * (1 - .26 * t) + deflection * t;
        const start = rib.getPointAt(t);
        const slope = -sag + random(-.40, .69);
        const tip = offset(start, heading(dir, slope + .17), reach);
        const curl = curve([start, offset(start, heading(dir - side * .09, slope + .23), reach * .35),
          offset(start, heading(dir + side * .06, slope - .06), reach * .72), tip]);
        const roll = bank + side * random(.24, 1.10), tint = ambient * random(.93, 1.16);
        // Consume the same design choices on both LODs so that the trunk,
        // branch tips and uneven skyline land at identical points.
        if (!distant) spray(foliage, curl, dir, reach * randomWidth(tierIndex, j), roll, tint, shape.color, false, true);
      }
    }
  }
  // The leader closes gradually with ever shorter laterals, ending in one
  // pointed candle. Their attachments spiral up through the final whorl.
  for (let i = 0; i < 8; i++) {
    const yaw = i * 2.39 + .41, t = i / 7, extent = .29 * (1 - .85 * t);
    const start = spine.getPointAt(.88 + .111 * t), mid = offset(start, heading(yaw), extent * .57);
    mid.y += extent * (.49 + .49 * t);
    const tip = offset(start, heading(yaw + .13), extent);
    tip.y += extent * (.43 + 1.7 * t);
    spray(foliage, curve([start, mid, tip]), yaw, extent * .65, .26 * Math.sin(i), 1, shape.color, distant);
  }
  return { Wood: wood, Foliage: foliage };
}

function randomWidth(tier, shoot) {
  return .31 + .055 * Math.sin(tier * 2.9 + shoot * 1.74);
}
