import { MathUtils, Vector3 } from "three";
import { addPlushForm } from "./classic-details.mjs";
import { bodyUV } from "./classic-atlas.mjs";

export const armLengthScale = 0.78;
// Local frame of the visitor's existing wrist. The same frame drives the
// round mitten and its print, so there are no separate finger tips.
const wrist = new Vector3(.7345, .9665, .1051);
const along = new Vector3(.7336, -.5159, .4424).normalize();
const palm = new Vector3(-.4785, .0701, .8753).normalize();
const across = along.clone().cross(palm).normalize();
const tip = .058;
const radius = .177;
const smooth = (v, a, b) => MathUtils.smoothstep(v, a, b);

export function sleeveField(x, y, z) {
  if (x < .12 || y < .48 || z < -.33 || z > .51 || y > 1.49) return { distance: 2, d: 0 };
  const dx = x - wrist.x, dy = y - wrist.y, dz = z - wrist.z;
  const d = dx * along.x + dy * along.y + dz * along.z;
  const t = MathUtils.clamp(d, -.35, tip);
  // A soft stuffed sleeve seated in the coat, ending in a single dome.
  const shoulder = 1 - smooth(t, -.35, -.09);
  const r = radius - .010 * shoulder - .012 * Math.exp(-(((t + .115) / .085) ** 2));
  const distance = Math.hypot(dx - along.x*t + .046*shoulder,
    dy - along.y*t + .037*shoulder, dz - along.z*t - .035*shoulder) - r;
  return { distance, d };
}

function addPalm(mesh, hand, side) {
  // Three small peach ovals around one soft central pad. Lay the print
  // against the curved mitten instead of sprouting knobs from its rim.
  for (const [x, y, rx, ry] of [
    [0, .046, .080, .060],
    [-.074, .137, .030, .033], [0, .164, .032, .033], [.074, .137, .030, .033],
  ]) {
    addPlushForm(mesh, hand, 5, 12, (v, a) => {
      const ring = Math.sin(Math.PI * v);
      const u = x + side * rx * ring * Math.cos(a);
      const d = y + ry * ring * Math.sin(a);
      const h = Math.sqrt(radius ** 2 - u ** 2 - Math.max(0, d - tip) ** 2);
      const p = wrist.clone().addScaledVector(along, d).addScaledVector(across, u)
        .addScaledVector(palm, h - .001 - .011 * Math.cos(Math.PI * v));
      p.x *= side;
      return p;
    }, () => bodyUV(.35, 1, 0));
  }
}

export function buildClassicArms(jointNames) {
  const mesh = { position: [], normal: [], uv: [], joints: [], weights: [], indices: [] };
  for (const side of [-1, 1]) addPalm(mesh, jointNames.indexOf(side < 0 ? "hand.L" : "hand.R"), side);
  return mesh;
}
