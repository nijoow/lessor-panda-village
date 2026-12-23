import { sleeveField } from "./classic-arms.mjs";
import { blendHaunchWeights, blendShoulders, fairLowerBelly } from "./classic-volume.mjs";
import { MathUtils, Vector3 } from "three";
import { bodyUV, kerchiefUV } from "./classic-atlas.mjs";
import { addPlushForm } from "./classic-details.mjs";

const smooth = (a, b, v) => MathUtils.smoothstep(v, a, b);
const clamp = MathUtils.clamp;
const floorY = 0.0368976;
const fieldStep = 0.042;
const surface = () => ({ position: [], normal: [], uv: [], joints: [], weights: [], indices: [] });

export function brushFrame(t) {
  const center = new Vector3((0.33 + 0.20 * t) * t * t, 0.68 - 0.095 * t + 0.815 * t * t, -0.245 - 1.43 * t + 0.38 * t * t);
  const tangent = new Vector3((0.66 + 0.60 * t) * t, -0.095 + 1.63 * t, -1.43 + 0.76 * t).normalize();
  const across = new Vector3(-tangent.z, 0, tangent.x).normalize();
  return { center, tangent, across, up: across.clone().cross(tangent) };
}

// Closest point on the curved brush axis. An ellipsoidal end preserves the
// taper in profile as well as from behind, without pinching the last rings.
function brushSample(x, y, z) {
  let t = clamp((-z - 0.245) / 1.12, 0, 1);
  for (let i = 0; i < 3; i++) {
    const dx = (0.33 + 0.20 * t) * t * t - x,
      dy = 0.68 - 0.095 * t + 0.815 * t * t - y,
      dz = -0.245 - 1.43 * t + 0.38 * t * t - z;
    const vx = (0.66 + 0.60 * t) * t,
      vy = -0.095 + 1.63 * t,
      vz = -1.43 + 0.76 * t;
    t = clamp(
      t - (dx * vx + dy * vy + dz * vz) / (vx * vx + vy * vy + vz * vz + (0.66 + 1.20 * t) * dx + 1.63 * dy + 0.76 * dz),
      -0.18,
      1.32,
    );
  }
  const dx = x - (0.33 + 0.20 * t) * t * t,
    dy = y - (0.68 - 0.095 * t + 0.815 * t * t),
    dz = z - (-0.245 - 1.43 * t + 0.38 * t * t);
  const radius = 0.208 + 0.133 * smooth(0.055, 0.55, t)
    + 0.025 * smooth(0.32, 0.61, t) - 0.068 * smooth(0.65, 1, t);
  const cap = t < 0 ? t / 0.16 : Math.max(0, (t - 0.78) / 0.22);
  return { t, distance: Math.hypot(dx, dy, dz, cap * radius) - radius };
}

function ellipsoid(x, y, z, rx, ry, rz) {
  const a = x / rx,
    b = y / ry,
    c = z / rz,
    length = Math.hypot(a, b, c);
  return length < 1e-7 ? -Math.min(rx, ry, rz) : (length * (length - 1)) / Math.hypot(a / rx, b / ry, c / rz);
}

// Waist and neckline are landmarks on the standing sculpt, in rig units.
const waistY = 0.70;
const originalNeckY = 1.50;
const upperTorsoScale = 0.75;
export const neckY = waistY + upperTorsoScale * (originalNeckY - waistY);

// A loft of elliptical sections under the scarf. Independent width,
// front and back rails let the belly roll under above the hind legs
// without pushing the haunch off its bench support.
const sections = [
  // height, half width, front, back
  [.468, .072, .044, -.117],
  [.525, .290, .180, -.224],
  [.602, .406, .292, -.313],
  [.710, .479, .358, -.376],
  [.812, .483, .378, -.398],
  [.930, .462, .368, -.389],
  [1.08, .420, .331, -.362],
  [1.19, .383, .319, -.341],
  [1.28, .359, .307, -.343],
  [1.38, .303, .243, -.284],
  [1.46, .035, .015, -.071],
];

function torso(x,y,z) {
  let j = 1;
  while (j < sections.length-1 && y > sections[j][0]) j++;
  const a = sections[j-1], b = sections[j];
  const prev = sections[Math.max(0,j-2)], next = sections[Math.min(sections.length-1,j+1)];
  const h = b[0]-a[0], t = clamp((y-a[0])/h, 0, 1);
  function rail(k) {
    const u = (b[k]-prev[k])/(b[0]-prev[0]);
    const v = (next[k]-a[k])/(next[0]-a[0]);
    return a[k]*(1+2*t)*(1-t)**2 + b[k]*t*t*(3-2*t) + h*t*(1-t)*((1-t)*u-t*v);
  }
  const w=rail(1), front=rail(2), back=rail(3);
  const radius=(front-back)/2;
  const core=(Math.hypot(x/w,(z-.5*(front+back))/radius)-1)*radius;
  const shell=Math.max(core,sections[0][0]-y,y-sections.at(-1)[0]);
  const pelvis = ellipsoid(x, y-.624, z+.038, .424, .172, .265);
  const chest = union(shell,pelvis,unionShare(shell,pelvis,.119),.119);
  const rump=ellipsoid(x, y-.891, z+.035-.028*(y-.74),
    .508+.033*smooth(.44,1.12,y),.566,.415+.007*smooth(.52,.83,y));
  const seat=(1-smooth(-.32,-.168,z))*(1-smooth(.53,.72,y));
  return MathUtils.lerp(chest,rump,seat);
}

function chestRadius(angle, y) {
  const sn = Math.sin(angle), cs = Math.cos(angle);
  let inside = 0, outside = 0.72;
  for (let i = 0; i < 14; i++) {
    const r = (inside + outside) / 2;
    if (torso(r * sn, y, -0.018 + r * cs) <= 0) inside = r;
    else outside = r;
  }
  return (inside + outside) / 2;
}

function unionShare(a, b, width) {
  return clamp(0.5 + (0.5 * (a - b)) / width, 0, 1);
}
const union = (a, b, h, k) => a + (b - a) * h - k * h * (1 - h);

// One implicit skin runs from the chest through the haunches, soles and tail.
// Its blend factors also distribute joint weights on either side of each junction.
function sculpt(x, y, z, detail) {
  // Round off the underside of the haunch where its weight rests on the bench.
  const seat = (1 - smooth(-0.34, -0.1, z)) * (1 - smooth(0.18, 0.47, Math.abs(x)));
  y -= 0.056 * seat * smooth(0.21, 0.37, y) * (1 - smooth(0.49, 0.72, y));
  // A convex outer haunch rolls over the thigh into a soft ankle.
  // Only the lateral rail moves. Keep the inner arch and the heel
  // support path fixed through the walking and seated poses.
  const bell = (v,width) => Math.exp(-((v/width)**2));
  const sideEase = smooth(.235,.395,Math.abs(x)) * (1-smooth(.51,.61,Math.abs(x))) *
    smooth(-.44,-.245,z) * (1-smooth(.68,.92,y));
  // The pelvis already carries most of the width. Blend the outer thigh
  // into that curve without a second bulge at the waist.
  const hip = .031*bell(y-.641,.178);
  const ankle = .049*bell(y-.268,.105) + .020*bell(y-.389,.090);
  const bindX = x;
  x -= Math.sign(x)*sideEase*(hip-ankle-.013*bell(y-.415,.082));
  const trunk = torso(x, y, z);
  const right = Math.abs(x);
  // Paired thighs lead away from the pelvis at a slight angle. Their
  // outer curve is separate from both the belly and the planted paws.
  const reach = smooth(.23,.66,y);
  const upper = ellipsoid(right-(.282-.088*reach),y-.478,z+.008,.217,.238,.235);
  const lower = ellipsoid(right-.271,y-.307,z+.092,.16,.193,.165);
  const leg = union(upper,lower,unionShare(upper,lower,.118),.118);
  const px = right-.27, pz = z+.105;
  // Three soft toe lobes share a single pad. The heel stays short and the
  // underside stays broad enough for the animated heel-to-toe roll.
  const groove = Math.exp(-(((Math.abs(px) - 0.054) / 0.022) ** 2)) * smooth(0.028, 0.123, pz);
  const pawY = floorY + 0.095;
  let paw = ellipsoid(px, y - pawY, pz + 0.023 * groove, 0.205, y < pawY ? 0.095 : 0.147 - 0.022 * groove, 0.185);
  if (pz > 0 && pz < 0.31 && y < 0.32 && Math.abs(px) < 0.28) {
    for (const off of [-.114, 0, .114]) {
      const outer = Math.abs(off) / .114;
      const toe = ellipsoid(px - off, y - 0.135 + 0.006 * outer, pz - 0.149 + 0.023 * outer, .079, .079, .083);
      paw = union(paw, toe, unionShare(paw, toe, 0.022), 0.022);
    }
  }
  const hp = unionShare(leg, paw, 0.084),
    limb = union(leg, paw, hp, 0.084);
  const hl = unionShare(trunk, limb, .155),
    fur = union(trunk, limb, hl, .155);
  const brush = z < 0.055 ? brushSample(bindX, y, z) : { t: 0, distance: 3 };
  const ht = unionShare(fur, brush.distance, 0.205);
  const body = union(fur, brush.distance, ht, 0.205);
  // The arm and chest share a skin and normals all the way through
  // the axilla. Preserve independent movement at the elbow and wrist.
  const sleeve = sleeveField(Math.abs(bindX),y,z);
  const blend = .108*(1-smooth(.48,.64,right))+.012;
  const arm = unionShare(body, sleeve.distance, blend);
  const value = union(body, sleeve.distance, arm, blend);
  if (!detail) return value;
  return { arm, station:sleeve.t, t: clamp(brush.t, 0, 1), limb: hl * (1 - ht), paw: hp, tail: ht, groove };
}

function furAt(x, y, z, d) {
  const t = d.t;
  const belly = Math.exp(-((x * x / .12) + ((y - .78) ** 2 / .094))) * smooth(.10, .31, z);
  const base = 0.326 + 0.083 * smooth(0.29, 1.24, y) + .052 * belly;
  const toes = smooth(0.035, 0.145, z + 0.105) * (1 - smooth(0.13, 0.24, y));
  const leg = 0.215 + 0.088 * smooth(.124, .525, y) + .126 * toes - 0.085 * d.groove;
  const cocoa = MathUtils.lerp(MathUtils.lerp(base, leg, d.limb),
    .37 - .095*smooth(.35,.98,d.station), d.arm);
  const azimuth = Math.atan2(y - (0.68 - 0.095 * t + 0.815 * t * t), x - (0.33 + 0.20 * t) * t * t);
  const pigment = cocoa + 0.11 * d.tail * smooth(0.22, 0.46, t) * Math.sin(azimuth);
  const px = Math.abs(x) - 0.264,
    pz = z + 0.105;
  const bean = (dx, dz, rx, rz) => 1 - smooth(0.74, 1.1, Math.hypot((px - dx) / rx, (pz - dz) / rz));
  let pads = bean(0, -0.024, 0.083, 0.056);
  for (const off of [-0.081, 0, 0.081])
    pads = Math.max(pads, bean(off, 0.07 - (0.025 * Math.abs(off)) / 0.081, 0.033, 0.039));
  return bodyUV(pigment, pads * (1 - smooth(0.072, 0.105, y)) * d.limb, d.tail * t);
}

export function buildClassicBody(jointNames) {
  const mesh = surface();
  const bone = (name) => jointNames.indexOf(name);
  const hips = bone("hips"),
    spine = bone("spine");
  const hind = [".L", ".R"].map((side) => ["leg", "shin", "foot"].map((name) => bone(name + side)));
  const tail = ["tail.01", "tail.02", "tail.03"].map(bone);
  const sleeves = [".L", ".R"].map(side => ["arm","forearm","hand"].map(name=>bone(name+side)));
  const step = fieldStep,
    origin = [-1.128, -0.064, -1.9],
    counts = [56, 44, 65];
  const [nx, ny, nz] = counts,
    plane = nx * ny,
    total = plane * nz,
    strides = [1, nx, plane];
  const values = new Float32Array(total),
    cell = new Int32Array(total).fill(-1);
  const corners = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  const edges = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        values[i + nx * j + plane * k] = sculpt(origin[0] + i * step, origin[1] + j * step, origin[2] + k * step);
      }
  const gradient = (x, y, z) =>
    new Vector3(
      sculpt(x + 0.001, y, z) - sculpt(x - 0.001, y, z),
      sculpt(x, y + 0.001, z) - sculpt(x, y - 0.001, z),
      sculpt(x, y, z + 0.001) - sculpt(x, y, z - 0.001),
    ).multiplyScalar(500);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const idx = i + nx * j + plane * k,
          first = values[idx] < 0;
        if (corners.every((c) => values[idx + c] < 0 === first)) continue;
        let sx = 0,
          sy = 0,
          sz = 0,
          hits = 0;
        for (const [a, b] of edges) {
          const va = values[idx + corners[a]],
            vb = values[idx + corners[b]];
          if (va < 0 === vb < 0) continue;
          const f = va / (va - vb);
          sx += (a & 1) + f * ((b & 1) - (a & 1));
          sy += ((a >> 1) & 1) + f * (((b >> 1) & 1) - ((a >> 1) & 1));
          sz += (a >> 2) + f * ((b >> 2) - (a >> 2));
          hits++;
        }
        const p = new Vector3(
          origin[0] + (i + sx / hits) * step,
          origin[1] + (j + sy / hits) * step,
          origin[2] + (k + sz / hits) * step,
        );
        const n = gradient(p.x, p.y, p.z);
        p.addScaledVector(n, -sculpt(p.x, p.y, p.z) / Math.max(0.01, n.lengthSq()));
        n.copy(gradient(p.x, p.y, p.z)).normalize();
        cell[idx] = mesh.position.length / 3;
        mesh.position.push(p.x, p.y, p.z);
        mesh.normal.push(n.x, n.y, n.z);
        const d = sculpt(p.x, p.y, p.z, true);
        mesh.uv.push(...furAt(p.x, p.y, p.z, d));
        const brush = d.tail * smooth(0.1, 0.32, d.t);
        // Anchor the saddle between the opposing thighs to the pelvis.
        const medial = smooth(.018, .196, Math.abs(p.x));
        const saddle = MathUtils.lerp(1, medial, smooth(.158, .316, p.y));
        const limb = d.limb * (1 - smooth(.37, .725, p.y)) * saddle;
        const back = 1 - limb - brush,
          // The webbing rides on the upper ribs. Let the front of the coat
          // turn with it while keeping the rear seat planted on the pelvis.
          chest = smooth(.605, .974 - .126 * smooth(-.24, .22, p.z), p.y);
        const foot = 1 - smooth(.18, .315, p.y),
          thigh = smooth(.206, .502, p.y);
        const leg = hind[Number(p.x > 0)],
          distal = smooth(0.26, 0.59, d.t),
          tip = smooth(0.56, 0.84, d.t);
        const shoulder = d.arm*smooth(.06,.295,d.station);
        const elbow = smooth(.202,.56,d.station), wrist = smooth(.398,.615,d.station);
        const sleeve = sleeves[Number(p.x>0)];
        const influence = [
          [sleeve[0], shoulder*(1-elbow)],
          [sleeve[1], shoulder*elbow*(1-wrist)],
          [sleeve[2], shoulder*elbow*wrist],
          [hips, back * (1 - chest)*(1-shoulder)],
          [spine, back * chest*(1-shoulder)],
          [leg[0], limb * (1 - foot) * thigh],
          [leg[1], limb * (1 - foot) * (1 - thigh)],
          [leg[2], limb * foot],
          [tail[0], brush * (1 - distal)],
          [tail[1], brush * distal * (1 - tip)],
          [tail[2], brush * distal * tip],
        ]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4);
        const sum = influence.reduce((s, pair) => s + pair[1], 0);
        for (const [joint, w] of influence) {
          mesh.joints.push(joint);
          mesh.weights.push(w / sum);
        }
      }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const idx = i + nx * j + plane * k;
        for (let a = 0; a < 3; a++) {
          if (values[idx] < 0 === values[idx + strides[a]] < 0) continue;
          const u = strides[(a + 1) % 3],
            v = strides[(a + 2) % 3];
          const p = cell[idx],
            q = cell[idx - u],
            r = cell[idx - u - v],
            s = cell[idx - v];
          if (Math.min(p, q, r, s) < 0) throw Error("Unclosed visitor skin");
          if (values[idx] < 0) mesh.indices.push(p, q, r, p, r, s);
          else mesh.indices.push(p, r, q, p, s, r);
        }
      }
  fairLowerBelly(mesh);
  blendHaunchWeights(mesh, hips, hind);
  blendShoulders(mesh, hips, spine, sleeves);
  // Keep the absolute plant of the existing village foot and bench clips.
  for (const sign of [-1, 1]) {
    let low = Infinity;
    for (let i = 0; i < mesh.position.length; i += 3)
      if (mesh.position[i] * sign > 0) low = Math.min(low, mesh.position[i + 1]);
    for (let i = 0; i < mesh.position.length; i += 3)
      if (mesh.position[i] * sign > 0)
        mesh.position[i + 1] += (floorY - low) * (1 - smooth(0.1, 0.18, mesh.position[i + 1]));
  }
  return mesh;
}

export function buildKerchief(jointNames) {
  const mesh = surface(),
    rings = 56;
  // Depth is measured from the actual torso. The high side edges ride
  // above the arm sockets. The gathered back falls lower under the knot.
  const section = [
    [1, 0], [.96, .032], [.81, .047], [.67, .022], [.58, .010], [.44, .031],
    [.25, .018], [.065, .017], [0, .008], [.036, -.004], [.44, -.009], [.94, -.009],
  ];
  function point(angle, v, depth) {
    const sn = Math.sin(angle), cs = Math.cos(angle);
    const distance = Math.abs(Math.atan2(Math.sin(angle), cs));
    const front = Math.max(0, 1 - (Math.hypot(distance, .055) - .055) / 1.25);
    const back = Math.max(0, -cs);
    const top = neckY + .032 - .013 * cs + .055 * back;
    const hem = top - (.051 + .349 * front + .218 * back ** 2);
    const y = MathUtils.lerp(hem, top, v) + .012 * Math.sin(3 * angle) * Math.sin(Math.PI * v);
    const gather = .009 * Math.sin(4 * angle + v * 2) * back;
    const fold = .018 * Math.sin(3 * angle - v * 4) * front;
    // The back roll encloses the small red binding still on the head scan.
    const radius = MathUtils.lerp(chestRadius(angle, y) + .021, .426 + .073 * sn * sn,
      smooth(.18, .55, back) * smooth(.46, .79, v));
    const r = radius + depth + (fold + gather) * Math.sin(Math.PI * v);
    return new Vector3(r * sn, y, -.018 + r * cs);
  }
  const spine = jointNames.indexOf("spine"),
    head = jointNames.indexOf("head"),
    n = section.length;
  for (let j = 0; j < rings; j++) {
    const angle = (2 * Math.PI * j) / rings;
    for (let k = 0; k < n; k++) {
      const [v, depth] = section[k],
        p = point(angle, v, depth);
      const prev = section[(k + n - 1) % n],
        next = section[(k + 1) % n];
      const along = point(angle, next[0], next[1]).sub(point(angle, prev[0], prev[1]));
      const around = point(angle + 0.001, v, depth).sub(point(angle - 0.001, v, depth));
      const normal = along.cross(around).normalize();
      mesh.position.push(...p.toArray());
      mesh.normal.push(...normal.toArray());
      const crease = Math.exp(-(((v - .58) / .08) ** 2));
      mesh.uv.push(...kerchiefUV(v, 0.31 + 0.29*Math.cos(2*angle+v*2) - 0.92*crease));
      const follow = 0.22 * smooth(neckY - 0.09, neckY + 0.04, p.y);
      mesh.joints.push(spine, head, 0, 0);
      mesh.weights.push(1 - follow, follow, 0, 0);
      const a = j * n + k,
        b = ((j + 1) % rings) * n + k,
        c = ((j + 1) % rings) * n + ((k + 1) % n),
        d = j * n + ((k + 1) % n);
      mesh.indices.push(a, d, c, a, c, b);
    }
  }
  // Tie opposite the sweep of the brush. Two folded ends spread out
  // over the back, with a softly pinched binding covering both roots.
  const knot = new Vector3(-.165, 1.16, -.445);
  for (const side of [-1, 1]) {
    addPlushForm(mesh, spine, 7, 10, (t, a) => {
      const width = Math.sin(Math.PI * t) ** .65;
      const x = knot.x + side * (.016 + .178 * t) + .079 * width * Math.cos(a);
      const y = knot.y - (side < 0 ? .154 : .189) * t + side * .037 * width * Math.cos(a);
      const z = -.453 + .89 * x * x + width * (.022 * Math.sin(a) + .012 * Math.cos(2 * a));
      return new Vector3(x, y, z);
    }, (t, a) => kerchiefUV(1 - t, .5 * Math.cos(2 * a)));
  }
  addPlushForm(mesh, spine, 9, 14, (t, a) => {
    const r = Math.sin(Math.PI * t) ** .74;
    const y = -.091 * Math.cos(Math.PI * t);
    const x = .108 * r * Math.cos(a);
    return knot.clone().add(new Vector3(x + .21 * y, y, -(.078 + .011 * Math.cos(4 * a + t)) * r * Math.sin(a) - .32 * x));
  }, (t, a) => kerchiefUV(.18 + .72 * t, .6 * Math.sin(a + 3 * t)));
  return mesh;
}

// Rear support patch above the front edge of the shared bench, in bind space.
export function isSeatContact(x, y, z) {
  return Math.abs(x) < .075 && Math.abs(y - .48) < .024 && Math.abs(z + .355) < .017;
}
