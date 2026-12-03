// Bake the in-place cycles played by the local and remote AnimationMixers.
// The native stride supplies the horizontal travel that matches world speed.
import { MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from "three";
import { accessorInfo, readComponent } from "../lib/glb.mjs";

const lateral = new Vector3(1, 0, 0);
const point = (bone) => bone.getWorldPosition(new Vector3());
const orientation = (bone) => bone.getWorldQuaternion(new Quaternion());
const rotationX = (radians) => new Quaternion().setFromAxisAngle(lateral, radians);
const rad = MathUtils.degToRad;

// Strike, full pad, heel rise, toe-off, recovery, leading heel. Per-phase
// smoothstep keeps the pad still through the load-bearing middle of stance.
const pitches = {
  RepaWalk: [
    [0, -24],
    [0.12, 0],
    [0.22, 0],
    [0.37, 19],
    [0.5, 43],
    [0.61, 51],
    [0.73, 15],
    [0.86, -18],
    [0.95, -27],
    [1, -24],
  ],
  RepaRun: [
    [0, -19],
    [0.075, 0],
    [0.13, 6],
    [0.28, 48],
    [0.4, 61],
    [0.54, 41],
    [0.7, 0],
    [0.86, -28],
    [1, -19],
  ],
};
const vertical = new Vector3(0, 1, 0);
const forward = new Vector3(0, 0, 1);

function rollAt(keys, phase) {
  const i = keys.findIndex(([end]) => end > phase);
  const [a, start] = keys[i - 1],
    [b, end] = keys[i];
  return rad(MathUtils.lerp(start, end, MathUtils.smoothstep(phase, a, b)));
}

function setWorldOrientation(bone, wanted) {
  bone.quaternion.copy(orientation(bone.parent).invert().multiply(wanted));
  bone.updateWorldMatrix(false, true);
}

function aim(bone, child, direction) {
  const previous = point(child).sub(point(bone)).normalize();
  const turn = new Quaternion().setFromUnitVectors(previous, direction.clone().normalize());
  setWorldOrientation(bone, turn.multiply(orientation(bone)));
}

function bottom(points, angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  let lowest = Infinity;
  for (const p of points) {
    lowest = Math.min(lowest, c * p.y - s * p.z);
  }
  return lowest;
}

// When the contact point moves from heel to toe, the horizontal rolling
// distance is the integral of the contact radius, not a rotation about one pivot.
function rollingArc(points) {
  const distance = new Map([[0, 0]]);
  for (const sign of [-1, 1]) {
    for (let d = sign; Math.abs(d) <= 75; d += sign) {
      distance.set(d, distance.get(d - sign) - rad(sign) * bottom(points, rad(d - sign / 2)));
    }
  }
  return (angle) => {
    const degrees = MathUtils.radToDeg(angle),
      d = Math.floor(degrees);
    return MathUtils.lerp(distance.get(d), distance.get(d + 1), degrees - d);
  };
}

function footTarget(foot, sole, angle, lift) {
  const target = point(foot);
  target.y += sole.flat - bottom(sole.points, angle) + lift;
  target.z += sole.travel(angle);
  return target;
}

function placeFoot(leg, shin, foot, target, rolled) {
  // Solve two fixed-length segments. The classic knee uses a forward pole even
  // when a nearly straight native leg supplies no reliable bending plane.
  leg.quaternion.copy(leg.userData.rest);
  shin.quaternion.copy(shin.userData.rest);
  leg.updateWorldMatrix(false, true);
  const hip = point(leg),
    knee = point(shin),
    ankle = point(foot);
  const upper = hip.distanceTo(knee),
    lower = knee.distanceTo(ankle);
  const axis = target.clone().sub(hip).normalize();
  const distance = Math.min(upper + lower - 1e-6, hip.distanceTo(target));
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const pole = new Vector3(Math.sign(hip.x) * 0.035, 0, 1);
  pole.addScaledVector(axis, -pole.dot(axis)).normalize();
  const kneeDirection = axis
    .clone()
    .multiplyScalar(along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)));
  aim(leg, shin, kneeDirection);
  aim(shin, foot, target.sub(point(shin)));
  setWorldOrientation(foot, rolled);
}

function swingArm(arm, elbow, hand, phase, side, running) {
  // The upper paw swings opposite its hind paw. The elbow leads on the
  // backswing and the forepaw catches up on the way forward.
  const wave = phase * 2 * Math.PI + 0.29;
  const swing = -Math.cos(wave);
  const upper = rad((running ? -10 : -6) + swing * (running ? 44 : 30));
  const bend = rad((running ? 51 : 27) + (running ? 10 : 6) * -Math.cos(wave - 0.48));
  // Begin from bind rotations each time to retain natural axial roll.
  arm.quaternion.copy(arm.userData.rest);
  elbow.quaternion.copy(elbow.userData.rest);
  arm.updateWorldMatrix(false, true);
  const direction = (pitch, spread) => new Vector3(side * spread, -Math.cos(pitch), Math.sin(pitch));
  // The elbow clears the flank on the backswing; the paw passes nearer the belly going forward.
  const reach = (1 + swing) / 2;
  aim(arm, elbow, direction(upper, 0.54 - 0.17 * reach));
  aim(elbow, hand, direction(upper + bend, 0.22 - 0.27 * reach));
}

// The upper arm falls just behind the shoulder. A small elbow bend brings
// the wrist back to the side seam, with the mitten lower than the elbow.
function restForepaws(bones, amount, breath) {
  if (amount <= 0) return;
  for (const [suffix, side] of [["L", -1], ["R", 1]]) {
    const arm = bones.get("arm." + suffix), elbow = bones.get("forearm." + suffix), hand = bones.get("hand." + suffix);
    for (const [bone, child, spread, depth] of [[arm, elbow, 0.61, -0.19], [elbow, hand, 0.21, 0.14]]) {
      const native = bone.quaternion.clone();
      aim(bone, child, new Vector3(side * spread, -1, depth + 0.026 * breath));
      bone.quaternion.slerp(native, 1 - amount);
      bone.updateWorldMatrix(false, true);
    }
  }
}

function swingBrush(bones, phase, clip) {
  const cycle = phase * 2 * Math.PI;
  const running = clip === "RepaRun";
  for (const [i, name] of ["tail.01", "tail.02", "tail.03"].entries()) {
    const bone = bones.get(name);
    const lag = i * (running ? 0.68 : clip === "RepaWalk" ? 0.84 : 0.57);
    let yaw, pitch;
    if (clip === "RepaIdle") {
      // Return to the authored attitude at the seam into sitting or waving.
      yaw = [1.5, 2.1, 3.1][i] * (Math.sin(cycle - lag) + Math.sin(lag));
      pitch = [0.5, 0.9, 1.4][i] * (Math.cos(cycle - lag) - Math.cos(lag));
    } else if (clip === "RepaJump") {
      const airborne = Math.sin(Math.PI * phase) ** 2;
      yaw = 0;
      pitch = [3, 7, 10][i] * airborne * Math.sin(cycle - 0.65 * i);
    } else {
      yaw = [14.8, 20.3, 27.2][i] * Math.sin(cycle - lag) * (running ? 1.18 : 1);
      pitch = [1.9, 2.8, 4.1][i] * Math.sin(2 * cycle - 0.62 * i + 0.30) * (running ? 1.22 : 1);
    }
    const swing = new Quaternion().setFromAxisAngle(vertical, rad(yaw)).multiply(rotationX(rad(pitch)));
    setWorldOrientation(bone, swing.multiply(orientation(bone)));
  }
}

export function bakeVisitorGaits(source) {
  const { json } = source;
  const nodes = json.nodes.map((n) => {
    const bone = new Object3D();
    if (n.translation) bone.position.fromArray(n.translation);
    if (n.rotation) bone.quaternion.fromArray(n.rotation);
    if (n.scale) bone.scale.fromArray(n.scale);
    if (n.matrix) new Matrix4().fromArray(n.matrix).decompose(bone.position, bone.quaternion, bone.scale);
    bone.userData.rest = bone.quaternion.clone();
    return bone;
  });
  json.nodes.forEach((n, i) => n.children?.forEach((child) => nodes[i].add(nodes[child])));
  const root = nodes[json.scenes[json.scene].nodes[0]];
  root.updateMatrixWorld(true);
  const bones = new Map(json.nodes.map((n, i) => [n.name, nodes[i]]));
  const soles = {};
  const attrs = json.meshes[0].primitives[0].attributes;
  const positions = accessorInfo(source, attrs.POSITION);
  const joints = accessorInfo(source, attrs.JOINTS_0),
    weights = accessorInfo(source, attrs.WEIGHTS_0);
  for (const side of ["L", "R"]) {
    const foot = bones.get("foot." + side),
      ankle = point(foot);
    const joint = json.skins[0].joints.indexOf(nodes.indexOf(foot));
    const points = [];
    for (let i = 0; i < positions.accessor.count; i++) {
      if (readComponent(positions, i, 1) > 0.18) continue;
      for (let k = 0; k < 4; k++) {
        if (readComponent(joints, i, k) === joint && readComponent(weights, i, k) > 0.999) {
          points.push({ y: readComponent(positions, i, 1) - ankle.y, z: readComponent(positions, i, 2) - ankle.z });
        }
      }
    }
    if (!points.length) throw Error("No rigid support pad for foot." + side);
    soles[side] = { points, flat: Math.min(...points.map((p) => p.y)), travel: rollingArc(points) };
  }

  const replacements = new Map();
  const otherClips = ["RepaIdle", "RepaSitDown", "RepaStandUp", "RepaJump"];
  for (const clip of json.animations.filter((a) => pitches[a.name] || otherClips.includes(a.name))) {
    const walkingOrRunning = Boolean(pitches[clip.name]);
    const channels = clip.channels.map((ch) => {
      const sampler = clip.samplers[ch.sampler];
      const accessor = accessorInfo(source, sampler.output);
      const bone = nodes[ch.target.node],
        path = ch.target.path;
      const value = path === "rotation" ? bone.quaternion : path === "translation" ? bone.position : bone.scale;
      const name = json.nodes[ch.target.node].name;
      const tailMotion = walkingOrRunning || clip.name === "RepaIdle" || clip.name === "RepaJump";
      const changed = (path === "rotation" && (
        (clip.name !== "RepaJump" && /^(arm|forearm)\./.test(name)) ||
        (tailMotion && name.startsWith("tail.")) ||
        (walkingOrRunning && /^(leg|shin|foot)\./.test(name))
      )) || (walkingOrRunning && name === "hips" && (path === "rotation" || path === "translation"));
      return { accessor, input: sampler.input, value, changed, samples: [] };
    });
    const first = channels.find((ch) => ch.changed);
    const frames = first.accessor.accessor.count;
    for (let f = 0; f < frames; f++) {
      const phase = f / (frames - 1);
      for (const { accessor, input, value } of channels) {
        // Native bake uses one dense time grid and static two-key tracks.
        const count = accessor.accessor.count;
        if (input !== first.input && count !== 2) throw Error("Unexpected gait sample grid");
        const i = count === 2 ? 0 : f;
        const components = Array.from({ length: accessor.elementCount }, (_, k) => readComponent(accessor, i, k));
        if (count === 2 && components.some((v, k) => Math.abs(readComponent(accessor, 1, k) - v) > 1e-5)) {
          throw Error("Expected constant two-key gait track");
        }
        value.fromArray(components);
      }
      root.updateMatrixWorld(true);
      if (walkingOrRunning) {
        const running = clip.name === "RepaRun";
        const stance = running ? 0.28 : 0.5;
        const hips = bones.get("hips");
        let lift =
          (running ? 0.602 : 0.595) + (0.038 * (1 - Math.cos(4 * Math.PI * (phase - 0.045)))) / 2 - point(hips).y;
        const feet = ["L", "R"].map((side) => {
          const bone = (name) => bones.get(name + "." + side);
          const t = (phase + (side === "R" ? 0.5 : 0)) % 1;
          const angle = rollAt(pitches[clip.name], t);
          const swing = Math.max(0, (t - stance) / (1 - stance));
          // The faster roll crosses more support vertices between samples. A small
          // pad compression centers the interpolation error around the ground.
          const clearance = (running ? 0.075 : 0.088) * Math.sin(Math.PI * swing) ** 2 - (running ? 0.00015 : 0.0002);
          const target = footTarget(bone("foot"), soles[side], angle, clearance);
          const rolled = rotationX(angle).multiply(orientation(bone("foot")));
          return { side, bone, t, target, rolled };
        });
        // Keep the original sole targets while the pelvis transfers weight to the supporting leg.
        const stride = phase * 2 * Math.PI;
        const load = Math.sin(stride);
        const pelvis = new Quaternion().setFromAxisAngle(vertical, rad((running ? 3.5 : 2.8) * Math.cos(stride)));
        pelvis.multiply(new Quaternion().setFromAxisAngle(forward, rad((running ? 1.7 : 2.3) * load)));
        pelvis.multiply(rotationX(rad(running ? 3.8 : 1.2)));
        hips.position.x -= (running ? 0.015 : 0.024) * load;
        setWorldOrientation(hips, pelvis.multiply(orientation(hips)));
        for (const { bone, target } of feet) {
          const hip = point(bone("leg")), knee = point(bone("shin"));
          const reach = hip.distanceTo(knee) + knee.distanceTo(point(bone("foot"))) - 0.001;
          const span = (target.x - hip.x) ** 2 + (target.z - hip.z) ** 2;
          lift = Math.min(lift, target.y + Math.sqrt(Math.max(0, reach ** 2 - span)) - hip.y);
        }
        hips.position.y += lift;
        hips.updateWorldMatrix(false, true);
        swingBrush(bones, phase, clip.name);
        for (const { side, bone, t, target, rolled } of feet) {
          placeFoot(bone("leg"), bone("shin"), bone("foot"), target, rolled);
          swingArm(bone("arm"), bone("forearm"), bone("hand"), t, side === "L" ? -1 : 1, running);
        }
      } else if (clip.name === "RepaJump") {
        swingBrush(bones, phase, clip.name);
      } else {
        if (clip.name === "RepaIdle") swingBrush(bones, phase, clip.name);
        let amount = 1;
        if (clip.name === "RepaSitDown") amount = 1 - MathUtils.smoothstep(phase, 0, 0.5);
        if (clip.name === "RepaStandUp") amount = MathUtils.smoothstep(phase, 0.5, 1);
        restForepaws(bones, amount, clip.name === "RepaIdle" ? Math.sin(phase * 2 * Math.PI) : 0);
      }
      for (const ch of channels.filter((ch) => ch.changed)) {
        const value = ch.value.clone();
        if (value.isQuaternion) {
          value.normalize();
          if (ch.last && ch.last.dot(value) < 0) value.set(-value.x, -value.y, -value.z, -value.w);
          ch.last = value;
        }
        ch.samples.push(...value.toArray());
      }
    }
    for (const ch of channels.filter((ch) => ch.changed)) {
      replacements.set(ch.accessor.accessor.bufferView, Buffer.from(Float32Array.from(ch.samples).buffer));
    }
  }
  return replacements;
}
