import { BENCH_MOTION, RESIDENT_IDS, RESIDENT_STOPS, ROUTINE_SECONDS, type ResidentId } from "@/constants/world/residents";
import { PLAYER_ANIM, RESIDENT_GESTURES, isResidentGesture, type ResidentGesture } from "@/constants/playerAnimations";

export interface Greeting { resident: ResidentId; at: number; x: number; z: number; gesture?: ResidentGesture }
export const GREETING_RANGE = 4.6;
export const GREETING_DURATION = 3400;

const distanceAtStop = new Map<(typeof RESIDENT_STOPS.repa)[number], number>();
for (const id of RESIDENT_IDS) {
  const stops = RESIDENT_STOPS[id];
  let distance = 0;
  for (const [index, stop] of stops.entries()) {
    const last = stops[index - 1];
    if (last) distance += Math.hypot(stop.x - last.x, stop.z - last.z);
    distanceAtStop.set(stop, distance);
  }
}

function smooth(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

function angleDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

// A short acceleration ramp at each endpoint leaves the middle of a leg at constant pace.
function legProgress(elapsed: number, duration: number) {
  const ramp = Math.min(0.60, duration / 2);
  const cruise = 1 / (duration - ramp);
  const edge = Math.min(elapsed, duration - elapsed);
  const rate = cruise * Math.min(1, edge / ramp);
  const rampDistance = edge * rate / 2;
  const fraction = edge >= ramp ? (elapsed - ramp / 2) * cruise
    : elapsed < ramp ? rampDistance : 1 - rampDistance;
  return { fraction, rate };
}

export function residentAt(id: ResidentId, now: number) {
  const seconds = ((now / 1000) % ROUTINE_SECONDS + ROUTINE_SECONDS) % ROUTINE_SECONDS;
  const stops = RESIDENT_STOPS[id];
  let i = stops.length - 1;
  while (i > 0 && seconds < stops[i].arrival) i--;
  const stop = stops[i], next = stops[i + 1];
  const walked = distanceAtStop.get(stop)!;
  if (next && seconds >= stop.leave) {
    const elapsed = seconds - stop.leave;
    const duration = next.arrival - stop.leave;
    const { fraction, rate } = legProgress(elapsed, duration);
    const dx = next.x - stop.x, dz = next.z - stop.z;
    const length = Math.hypot(dx, dz);
    // On the final short approach, shuffle onto the step already facing out.
    const heading = next.rest === PLAYER_ANIM.SIT ? next.ry : Math.atan2(dx, dz);
    const turn = Math.min(1.1, duration / 2);
    const ry = heading - angleDelta(stop.ry, heading) * (1 - smooth(elapsed / turn))
      + angleDelta(heading, next.ry) * smooth(1 - (duration - elapsed) / turn);
    // Stay on the shared footrest until the body clears it sideways.
    const seatDistance = stop.rest === PLAYER_ANIM.SIT ? fraction * length
      : next.rest === PLAYER_ANIM.SIT ? (1 - fraction) * length : Infinity;
    const step = 1 - smooth((seatDistance - BENCH_MOTION.stepDownFrom) / (BENCH_MOTION.clearDistance - BENCH_MOTION.stepDownFrom));
    return { x: stop.x + dx * fraction, z: stop.z + dz * fraction - BENCH_MOTION.forwardShift * step, ry,
      height: BENCH_MOTION.height * step, standingUp: false,
      speed: length * rate, walkDistance: walked + fraction * length,
      actionSeconds: elapsed, action: PLAYER_ANIM.WALK, line: "" };
  }
  let line = "";
  if (id === "remi" && seconds >= 57 && seconds < 60) line = "레파야, 다리 밑에 봐.";
  if (id === "repa" && seconds >= 60 && seconds < 63) line = "어, 꽃잎 배다.";
  // The same seated interval continues across the end of Repa's daily loop.
  const last = stops[stops.length - 1];
  const carry = i === 0 && last.x === stop.x && last.z === stop.z && last.rest === stop.rest
    ? ROUTINE_SECONDS - last.arrival : 0;
  if (stop.gesture) {
    const elapsed = seconds - stop.arrival - stop.gesture.after;
    if (elapsed >= 0 && elapsed < RESIDENT_GESTURES[stop.gesture.action].seconds)
      return { x: stop.x, z: stop.z, ry: stop.ry, height: 0, standingUp: false, speed: 0, walkDistance: walked,
        actionSeconds: elapsed, action: stop.gesture.action, line };
  }
  const elapsed = seconds - stop.arrival + carry;
  const standingUp = stop.rest === PLAYER_ANIM.SIT && !!next && seconds >= stop.leave - BENCH_MOTION.stand;
  const actionSeconds = standingUp ? seconds - (stop.leave - BENCH_MOTION.stand) : elapsed;
  const step = stop.rest !== PLAYER_ANIM.SIT ? 0 : standingUp
    ? smooth(actionSeconds / BENCH_MOTION.stand) : 1 - smooth(elapsed / BENCH_MOTION.sit);
  // Turn toward a consecutive standstill pose before its clip starts.
  const ry = next && next.x === stop.x && next.z === stop.z
    ? stop.ry + angleDelta(stop.ry, next.ry) * smooth(1 - (stop.leave - seconds) / 1.2)
    : stop.ry;
  return { x: stop.x, z: stop.z - BENCH_MOTION.forwardShift * step, ry, speed: 0, walkDistance: walked,
    height: BENCH_MOTION.height * step, standingUp,
    actionSeconds, action: standingUp ? PLAYER_ANIM.IDLE : stop.rest, line };
}

export function nearestResident(x: number, z: number, at: number) {
  let distance = GREETING_RANGE, nearest: ResidentId | null = null;
  for (const id of RESIDENT_IDS) {
    const pose = residentAt(id, at);
    const meters = Math.hypot(x - pose.x, z - pose.z);
    if (meters < distance) { nearest = id; distance = meters; }
  }
  return nearest;
}

// A planted performance needs a full pause. A cue received while walking or
// sitting is kept until the next pause, without sliding or abandoning the route.
export function gestureStart(id: ResidentId, at: number, action: ResidentGesture) {
  const period = ROUTINE_SECONDS * 1000;
  const cycle = Math.floor(at / period) * period;
  const duration = RESIDENT_GESTURES[action].seconds * 1000;
  for (const base of [cycle, cycle + period]) {
    for (const stop of RESIDENT_STOPS[id]) {
      if (stop.rest !== PLAYER_ANIM.IDLE) continue;
      const start = Math.max(at, base + stop.arrival * 1000);
      if (start + duration <= base + stop.leave * 1000) return start;
    }
  }
  return Infinity;
}

export function readGreeting(value: unknown, now: number): Greeting | null {
  if (!value || typeof value !== "object") return null;
  const { resident, at, x, z, gesture } = value as Partial<Greeting>;
  if ((resident !== "repa" && resident !== "remi") || typeof at !== "number" || !Number.isSafeInteger(at) ||
      at > now + 350 || now - at > (ROUTINE_SECONDS + 3) * 1000 || typeof x !== "number" || typeof z !== "number" ||
      !Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (gesture !== undefined && !isResidentGesture(gesture)) return null;
  const end = gesture ? gestureStart(resident, at, gesture) + RESIDENT_GESTURES[gesture].seconds * 1000 : at + GREETING_DURATION;
  if (!Number.isFinite(end) || now >= end) return null;
  const pose = residentAt(resident, at);
  if (Math.hypot(x - pose.x, z - pose.z) > GREETING_RANGE) return null;
  return gesture ? { resident, at, x, z, gesture } : { resident, at, x, z };
}

// Deterministic ordering makes simultaneous greetings resolve identically on both screens.
export function preferredGreeting(previous: Greeting | undefined, next: Greeting, now: number) {
  // An offline greeting may have been stamped before the device clock was corrected.
  if (!previous || previous.at > now + 350) return next;
  if (previous.gesture && now >= gestureStart(previous.resident, previous.at, previous.gesture)
      + RESIDENT_GESTURES[previous.gesture].seconds * 1000 && next.at >= previous.at) return next;
  const slot = Math.floor(next.at / 5200) - Math.floor(previous.at / 5200);
  if (slot !== 0) return slot > 0 ? next : previous;
  if (previous.gesture || next.gesture) {
    if (!previous.gesture) return next;
    if (!next.gesture) return previous;
    const order = next.at - previous.at || next.x - previous.x || next.z - previous.z;
    if (order !== 0) return order > 0 ? next : previous;
    return next.gesture > previous.gesture ? next : previous;
  }
  const order = next.at - previous.at || next.x - previous.x || next.z - previous.z;
  return order < 0 ? next : previous;
}

export function residentScene(id: ResidentId, now: number, greeting?: Greeting) {
  const pose = residentAt(id, now);
  if (!greeting || greeting.resident !== id) return pose;
  if (greeting.gesture) {
    if (now < greeting.at || now - greeting.at > (ROUTINE_SECONDS + 3) * 1000) return pose;
    const start = gestureStart(id, greeting.at, greeting.gesture);
    const elapsed = (now - start) / 1000;
    if (elapsed < 0 && now - greeting.at < 1600)
      return { ...pose, line: pose.line || `다음에 멈추면 ${RESIDENT_GESTURES[greeting.gesture].label}` };
    if (elapsed >= 0 && elapsed < RESIDENT_GESTURES[greeting.gesture].seconds)
      return { ...pose, action: greeting.gesture, actionSeconds: elapsed,
        line: pose.line || RESIDENT_GESTURES[greeting.gesture].label };
    return pose;
  }
  const age = now - greeting.at;
  const delay = id === "repa" ? 620 : 120;
  if (age < delay || age >= GREETING_DURATION) return pose;
  const onset = greeting.at + delay;
  const initial = residentAt(id, onset);
  // A greeting spanning the footrest must leave the planted transfer on its own clock.
  const release = greeting.at + GREETING_DURATION;
  const destination = residentAt(id, release);
  if (initial.height > 0 || initial.action === PLAYER_ANIM.SIT || initial.standingUp ||
      destination.height > 0 || destination.action === PLAYER_ANIM.SIT || destination.standingUp)
    return { ...pose, line: age < 2300 ? "응, 안녕." : pose.line };

  // Slow the routine clock to a halt, then catch it up along the original route.
  // The position, facing, planted foot and any bench height all use that same clock.
  const brakeMs = 360;
  const elapsed = age - delay;
  const braking = Math.min(elapsed / brakeMs, 1);
  const heldTime = onset + brakeMs * (braking - braking * braking / 2);
  const returnMs = GREETING_DURATION - 2300;
  const u = Math.max(0, (age - 2300) / returnMs);
  const t = smooth(u);
  const route = residentAt(id, heldTime + (now - heldTime) * t);
  const rate = 1 - braking + t + (now - heldTime) * 6 * u * (1 - u) / returnMs;
  const held = residentAt(id, onset + brakeMs / 2);
  const face = Math.atan2(greeting.x - held.x, greeting.z - held.z);
  const wave = u === 0;
  let ry = route.ry + angleDelta(held.ry, face) * smooth(elapsed / 850);
  if (!wave) {
    // The feet catch up faster than real time. Give the head its own shortest
    // turn, matching the routine's angular velocity at the instant of release.
    const end = destination.ry;
    const endRate = angleDelta(residentAt(id, release - 1).ry, end); // radians per ms
    ry = face + angleDelta(face, end) * t - endRate * returnMs * u * u * (1 - u);
  }
  return { ...route, ry, speed: route.speed * rate,
    action: wave ? PLAYER_ANIM.WAVE : route.action,
    actionSeconds: wave ? elapsed / 1000 : route.actionSeconds,
    line: age < 2300 ? (id === "remi" ? "어, 안녕!" : "응, 안녕.") : route.line };
}
