// Fit the pre-overhaul red panda to the village's animated skeleton in bind space.
import { Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { encodeGlb } from "../lib/glb.mjs";

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Keep the brush attached low on the rump. Its weight drops the middle
// before the distal rings curl out to the side and back up.
function brushCenter(t) {
  return new Vector3(
    0.73 * t * t - 0.075 * Math.sin(Math.PI * t),
    0.69 - 0.18 * Math.sin(Math.PI * t) + 0.50 * t * t,
    -0.58 - 1.54 * t - 0.095 * Math.sin(Math.PI * t),
  );
}

export async function loadClassicMesh(source) {
  const json = structuredClone(source.json);
  // Decode the quantized authoring mesh without initializing browser texture loaders in Node.
  delete json.images;
  delete json.textures;
  delete json.materials;
  delete json.animations;
  delete json.meshes[0].primitives[0].material;
  const bytes = encodeGlb({ json, bin: source.bin });
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  scene.updateMatrixWorld(true);
  const mesh = scene.getObjectByName("char1");
  const skin = mesh.skeleton;
  // Mesh quantization is folded into the inverse bind matrices. Undo it once
  // in the original rest pose, including the cm-to-world transform.
  const decode = new Matrix4().multiplyMatrices(skin.bones[0].matrixWorld, skin.boneInverses[0]);
  const geometry = mesh.geometry;
  const { position, uv, skinIndex, skinWeight } = geometry.attributes;
  const points = [],
    texcoords = new Float32Array(uv.count * 2);
  for (let i = 0; i < position.count; i++) {
    points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(decode));
    texcoords.set([uv.getX(i), uv.getY(i)], i * 2);
  }
  const canonical = new Map(),
    weld = new Uint32Array(points.length);
  for (const [i, p] of points.entries()) {
    const key = p
      .toArray()
      .map((v) => Math.round(v * 1e5))
      .join(",");
    if (!canonical.has(key)) canonical.set(key, i);
    weld[i] = canonical.get(key);
  }
  return {
    points,
    weld,
    texcoords,
    indices: geometry.index.array,
    skinIndex,
    skinWeight,
    bones: skin.bones.map((b) => b.name),
  };
}

export function fitClassicSkin(classic, jointNames) {
  const { points, skinIndex, skinWeight, bones } = classic;
  const position = new Float32Array(points.length * 3);
  const joints = new Uint8Array(points.length * 4);
  const weights = new Float32Array(points.length * 4);
  const flankWeights = new Float32Array(points.length);
  const boneId = new Map(jointNames.map((name, i) => [name, i]));
  const soleHeight = 0.0368976; // Plant height in the village locomotion clips' bind pose.
  const padMinimum = [Infinity, Infinity];

  for (const [i, p] of points.entries()) {
    const { x, y, z } = p,
      side = Math.abs(x),
      sign = Math.sign(x);
    let head = 0,
      tail = 0;
    for (let k = 0; k < 4; k++) {
      const name = bones[skinIndex.getComponent(i, k)],
        w = skinWeight.getComponent(i, k);
      if (name === "Head" || name === "headfront" || name === "head_end") head += w;
      if (name.startsWith("Tail")) tail += w;
    }

    const legRegion = (1 - smooth(0.46, 0.79, y)) * (1 - tail);
    const cheek = head * Math.exp(-(((y - 1.78) / 0.31) ** 2)) * smooth(0.23, 0.61, side);
    const eye =
      head * smooth(0.99, 1.08, z) * Math.exp(-(((side - 0.248) / 0.105) ** 4 + ((y - 1.946) / 0.102) ** 4));
    const ear = head * smooth(2.43, 2.71, y);
    let px = x * (1 + 0.047 * cheek - 0.025 * ear) + Math.tanh(x / 0.15) * legRegion * 0.045;
    let py = y + 0.11 * Math.sin(Math.PI * smooth(0.0, 0.95, y)) - head * 0.025;
    let pz = z - 0.5 + 0.14 * (1 - smooth(0.17, 0.65, y)) * (1 - tail);
    const rump =
      (1 - smooth(0.23, 0.44, side)) *
      (1 - smooth(-0.28, 0.04, pz)) *
      smooth(0.23, 0.39, y) *
      (1 - smooth(0.57, 0.8, y)) *
      (1 - tail);
    py -= 0.062 * rump;
    px += (x - sign * 0.248) * eye * 0.16;
    py += (y - 1.946) * eye * 0.15;
    pz += eye * 0.012;
    // Sculpt the instep and a projecting ball of the foot into the original
    // continuous scan. A readable toe and heel give the rolling contact a silhouette.
    const pad = (1 - smooth(0.085, 0.315, y)) * (1 - tail);
    const toe = smooth(0.46, 0.71, z);
    const instep = Math.exp(-(((y - 0.21) / 0.105) ** 2)) * (1 - tail);
    pz += pad * (0.15 * toe - 0.044 * (1 - toe)) - instep * 0.035;
    const hock = Math.exp(-(((y - 0.205) / 0.19) ** 2)) * (1 - smooth(0.32, 0.55, z));
    pz += 0.118 * hock * smooth(0.07, 0.23, side) * (1 - tail);
    px += (x - sign * 0.29) * (pad * (0.08 + 0.13 * toe) - instep * 0.16);
    py += pad * toe * (0.024 + 0.055 * Math.sin(Math.PI * smooth(0.005, 0.23, y)));
    // Open the front arch between the thighs while keeping the back of the rump seated.
    py +=
      0.118 *
      (1 - smooth(0.07, 0.41, side)) *
      smooth(0.19, 0.38, y) *
      (1 - smooth(0.48, 1.00, y)) *
      smooth(0.33, 0.67, z) *
      (1 - tail);
    const sole = 1 - smooth(0.04, 0.2, y);
    py += sole * (0.041 * ((z - 0.51) / 0.23) ** 2 + 0.02 * ((side - 0.29) / 0.18) ** 2);

    // The old sculpt welded the entire mitt to the belly. Recess its outer
    // surface into the flank before the independently rigged shoulder is fitted.
    // Keep the chest, collar and back of the rump on their original surface.
    const flank =
      smooth(0.74, 0.94, side / Math.max(0.01, Math.hypot(x, z - 0.48))) *
      smooth(0.29, 0.465, side) *
      smooth(0.43, 0.61, y) *
      (1 - smooth(1.22, 1.44, y)) *
      (1 - head) *
      (1 - tail);
    flankWeights[i] = flank;
    const radius = 0.495 + 0.072 * Math.sin(Math.PI * smooth(0.3, 1.39, y));
    const ellipse = Math.hypot(x / radius, (z - 0.48) / 0.51);
    if (flank > 0 && ellipse > 0) {
      const inset = flank * (1 - 1 / ellipse);
      px -= x * inset;
      pz -= (z - 0.48) * inset;
    }

    // Shape the belly below the scarf, taper the ribcage under the shoulders
    // and separate the ankle from the round thigh. Preserve the seat and soles.
    const body = (1 - head) * (1 - tail);
    const belly = Math.exp(-(((y - 0.69) / 0.30) ** 2));
    const ribcage = Math.exp(-(((y - 1.10) / 0.18) ** 2));
    px *= 1 + body * (0.075 * belly - 0.045 * ribcage);
    pz += body * belly * smooth(0.02, 0.40, pz) * 0.035;
    const thighVolume = Math.exp(-(((y - 0.39) / 0.12) ** 2));
    const ankleTaper = Math.exp(-(((y - 0.20) / 0.085) ** 2));
    const hindLeg = body * smooth(0.13, 0.24, y) * (1 - smooth(0.47, 0.65, y));
    px += hindLeg * (px - sign * 0.32) * (0.11 * thighVolume - 0.28 * ankleTaper);
    pz += hindLeg * (pz - 0.19) * (0.08 * thighVolume - 0.22 * ankleTaper);

    // Reshape each cross-section around the curved axis of the brush. Its
    // striped coat stays attached as the broad middle narrows into a round tip.
    const tailDepth = Math.max(0, -z - 0.08);
    let depth = tailDepth,
      radialX = x,
      radialY = y - (0.69 + 0.32 * Math.sin(Math.PI * 0.56 * Math.min(1, depth / 1.28)));
    // Reshape the old brush's blunt end into a round cap in polar
    // coordinates. Even vertices from the same end plane receive distinct depths.
    if (tail > 0 && depth > 0.8) {
      const radius = Math.hypot(radialX / 0.51, radialY / 0.48);
      const theta = Math.atan2((depth - 0.8) / 0.48, radius);
      const cap = smooth(0.8, 1.01, depth);
      depth += cap * (0.8 + 0.48 * Math.sin(theta) - depth);
      const scale = 1 + cap * (Math.cos(theta) / Math.max(1e-6, radius) - 1);
      radialX *= scale;
      radialY *= scale;
    }
    const t = Math.min(1, depth / 1.28);
    const follow = tail * smooth(0.0, 0.19, t);
    if (follow > 0) {
      const center = brushCenter(t);
      const tangent = brushCenter(Math.min(1, t + 0.001)).sub(brushCenter(Math.max(0, t - 0.001))).normalize();
      const across = new Vector3(-tangent.z, 0, tangent.x).normalize();
      const up = new Vector3().crossVectors(across, tangent);
      const girth = 0.94 - 0.11 * smooth(0.03, 0.36, t) + 0.10 * Math.sin(Math.PI * t)
        - 0.31 * smooth(0.48, 1, t);
      center.addScaledVector(across, radialX * girth).addScaledVector(up, radialY * girth);
      px += follow * (center.x - x);
      py += follow * (center.y - y);
      pz += follow * (center.z - (z - 0.5));
    }
    position.set([px, py, pz], 3 * i);
    if (y < 0.08) padMinimum[Number(x > 0)] = Math.min(padMinimum[Number(x > 0)], py);

    const influences = new Map();
    const add = (name, value) => {
      if (value > 1e-7) influences.set(name, (influences.get(name) ?? 0) + value);
    };
    const limb = x < 0 ? ".L" : ".R";
    // The old bind assigns every tail vertex to Tail1. Distribute it along
    // three joints, with a short pelvis blend at its attachment.
    const onTail = tail * smooth(0.0, 0.2, tailDepth);
    const second = smooth(0.24, 0.65, tailDepth),
      third = smooth(0.72, 1.08, tailDepth);
    add("tail.01", onTail * (1 - second));
    add("tail.02", onTail * second * (1 - third));
    add("tail.03", onTail * third);
    add("head", head);
    const trunk = Math.max(0, 1 - head - onTail);
    const outer = smooth(0.03, 0.44, Math.abs(px)),
      rear = 1 - smooth(-0.22, 0.15, pz);
    const centerAnchor = 1 - (1 - smooth(0, 0.34, Math.abs(px))) * smooth(0.13, 0.53, py);
    const onLeg = (1 - smooth(0.21 + 0.1 * outer, 0.55 + 0.16 * outer, py)) * centerAnchor * (1 - tail);
    const thigh = smooth(0.24, 0.63, py + 0.055 * rear);
    const foot = 1 - smooth(0.137 + 0.032 * toe, 0.536 + 0.015 * toe, py + 0.042 * rear);
    add("leg" + limb, trunk * onLeg * (1 - foot) * thigh);
    add("shin" + limb, trunk * onLeg * (1 - foot) * (1 - thigh));
    add("foot" + limb, trunk * onLeg * foot);
    const spine = smooth(0.69, 1.1, y) * (1 - tail);
    add("spine", trunk * (1 - onLeg) * spine);
    add("hips", trunk * (1 - onLeg) * (1 - spine));
    const sorted = [...influences].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = sorted.reduce((sum, [, w]) => sum + w, 0);
    for (const [k, [name, w]] of sorted.entries()) {
      if (!boneId.has(name)) throw new Error("Missing visitor joint " + name);
      joints[4 * i + k] = boneId.get(name);
      weights[4 * i + k] = w / total;
    }
  }
  for (const [i, { x, y }] of points.entries()) {
    position[i * 3 + 1] += (soleHeight - padMinimum[Number(x > 0)]) * (1 - smooth(0.1, 0.36, y));
  }
  return { position, joints, weights, flankWeights };
}
