import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { addPlushForm } from "./classic-details.mjs";
import { bodyUV } from "./classic-atlas.mjs";

// Shoulder socket, upper arm, elbow, wrist, then the rounded mitten. Stations
// are in the same open bind pose as the village rig. Mirror one sculpt so the
// two paws have the same palm construction, including the raised pads.
const stations = [
  [.24, 1.175, .010, 0, 0],
  [.351, 1.135, .008, .118, .126],
  [.471, 1.086, -.010, .173, .164],
  [.579, 1.018, .003, .178, .165],
  [.658, .970, .029, .162, .159],
  [.735, .946, .074, .152, .148],
  [.78, .935, .117, .153, .143],
  [0.816, 0.912, 0.145, 0.161, 0.157],
  [0.867, 0.878, 0.178, 0.168, 0.163],
  [0.918, 0.845, 0.205, 0.158, 0.157],
  [0.962, 0.820, 0.231, 0.111, 0.109],
  [0.993, 0.805, 0.247, 0.070, 0.069],
  [1.011, 0.798, 0.255, 0, 0],
];
export const armLengthScale = 0.78;
const shoulderAnchor = new Vector3(0.498, 1.124, 0);
const centers = new CatmullRomCurve3(
  stations.map(([x,y,z], i) => {
    const p = new Vector3(x,y,z);
    if (i < 2) return p;
    return p.sub(shoulderAnchor).multiplyScalar(armLengthScale).add(shoulderAnchor);
  }),
  false,
  "catmullrom",
);
const radii = new CatmullRomCurve3(
  stations.map((s) => new Vector3(0.90*s[3], 0.92*s[4], 0)),
  false,
  "catmullrom",
);
const soft = (a, b, t) => MathUtils.smoothstep(t, a, b);

function surface(t, u) {
  const axis = centers.getTangent(t),
    center = centers.getPoint(t),
    r = radii.getPoint(t);
  const outer = new Vector3(1, 0, 0).addScaledVector(axis, -axis.x).normalize();
  const width = new Vector3().crossVectors(axis, outer);
  const angle = u * Math.PI * 2;
  const thumb = 0.009 * Math.exp(-(((t - 0.745) / 0.075) ** 2)) * Math.max(0, Math.cos(angle - 2.15)) ** 6;
  // Spread three rounded digits across the presenting side of the mitten.
  const palm = angle - .72 * Math.PI;
  const fingers = soft(.74, .91, t) * (1 - soft(.93, 1, t));
  const lobe = Math.cos(12 * palm) * Math.max(0, Math.cos(palm)) ** 2;
  return center
    .addScaledVector(axis, .049 * soft(.52, 1, t) + .009 * fingers * lobe)
    .addScaledVector(width, .009 * Math.sin(angle) * soft(.55, .72, t) * (1 - soft(.78, 1, t)))
    .addScaledVector(outer, (r.y + thumb) * Math.cos(angle))
    .addScaledVector(width, (r.x + thumb) * Math.sin(angle));
}

// Raised pads reuse the sole pigment. Set each into the curved palm so
// the three small beans stay distinct through the wrist roll in RepaWave.
function addPalm(data, side, hand) {
  const mirror = p => new Vector3(side * p.x, p.y, p.z);
  for (const [u, t, rx, ry] of [
    [.36, .71, .076, .048], [.275, .823, .029, .031],
    [.36, .845, .031, .034], [.445, .823, .029, .031],
  ]) {
    const center = mirror(surface(t, u));
    const across = mirror(surface(t, u + .001).sub(surface(t, u - .001))).normalize();
    const along = mirror(surface(t + .001, u).sub(surface(t - .001, u))).normalize();
    const normal = across.clone().cross(along).normalize().multiplyScalar(side);
    const up = normal.clone().cross(across);
    addPlushForm(data, hand, 5, 12, (v, a) => {
      const r = Math.sin(Math.PI * v);
      return center.clone()
        .addScaledVector(across, rx * r * Math.cos(a))
        .addScaledVector(up, ry * r * Math.sin(a))
        .addScaledVector(normal, (t < .78 ? -.019 : .006) - .029 * Math.cos(Math.PI * v));
    }, () => bodyUV(.35, 1, 0));
  }
}

// Swept circular sections along a bowed arm. Project onto the closest
// centreline segment, then evaluate the interpolated radius. A rounded
// end cap and three scallops support the raised cushions.
const path = Array.from({length:33},(_,i)=>{
  const t = i/32;
  const p = centers.getPoint(t);
  p.addScaledVector(centers.getTangent(t), .049*soft(.52,1,t));
  const radius = radii.getPoint(t);
  return {x:p.x,y:p.y,z:p.z,r:(radius.x+radius.y)/2};
});

export function sleeveField(x,y,z) {
  let distance=2;
  if (x<.14 || y<.51 || z<-.27 || z>.46 || y>1.46) return {distance,t:0};
  for (let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i];
    const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z;
    const vx=x-a.x, vy=y-a.y, vz=z-a.z;
    const ratio=MathUtils.clamp((dx*vx+dy*vy+dz*vz)/(dx*dx+dy*dy+dz*dz),0,1);
    const d=Math.hypot(vx-dx*ratio,vy-dy*ratio,vz-dz*ratio)-MathUtils.lerp(a.r,b.r,ratio);
    distance=Math.min(d,distance);
  }
  // Station weights follow an axial coordinate, not the winning sphere
  // in the distance field. This avoids a hard change at the elbow.
  const along = .785*(x-.498) - .494*(y-1.124) + .373*z;
  return {distance,t:MathUtils.clamp(.156+along*1.28,0,1)};
}

export function buildClassicArms(jointNames) {
  const data = { position: [], normal: [], uv: [], joints: [], weights: [], indices: [] };
  for (const side of [-1,1]) addPalm(data,side,jointNames.indexOf(side<0 ? "hand.L" : "hand.R"));
  return data;
}
