import { RESIDENT_IDS, RESIDENT_STOPS, ROUTINE_SECONDS, type ResidentId } from "@/constants/world/residents";
import { PLAYER_ANIM } from "@/constants/playerAnimations";

export interface Greeting { resident: ResidentId; at: number; x: number; z: number }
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

export function residentAt(id: ResidentId, now: number) {
  const seconds = ((now / 1000) % ROUTINE_SECONDS + ROUTINE_SECONDS) % ROUTINE_SECONDS;
  const stops = RESIDENT_STOPS[id];
  let i = stops.length - 1;
  while (i > 0 && seconds < stops[i].arrival) i--;
  const stop = stops[i], next = stops[i + 1];
  const walked = distanceAtStop.get(stop)!;
  if (next && seconds > stop.leave) {
    const secondsWalking = next.arrival - stop.leave;
    const t = (seconds - stop.leave) / secondsWalking;
    const dx = next.x - stop.x, dz = next.z - stop.z;
    const length = Math.hypot(dx, dz);
    return { x: stop.x + dx * t, z: stop.z + dz * t, ry: Math.atan2(dx, dz),
      speed: length / secondsWalking, walkDistance: walked + t * length,
      actionSeconds: seconds - stop.leave, action: PLAYER_ANIM.WALK, line: "" };
  }
  let line = "";
  if (id === "remi" && seconds >= 57 && seconds < 60) line = "레파야, 다리 밑에 봐.";
  if (id === "repa" && seconds >= 60 && seconds < 63) line = "어, 꽃잎 배다.";
  // The same seated interval continues across the end of Repa's daily loop.
  const last = stops[stops.length - 1];
  const carry = i === 0 && last.x === stop.x && last.z === stop.z && last.rest === stop.rest
    ? ROUTINE_SECONDS - last.arrival : 0;
  return { x: stop.x, z: stop.z, ry: stop.ry, speed: 0, walkDistance: walked,
    actionSeconds: seconds - stop.arrival + carry, action: stop.rest, line };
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

export function readGreeting(value: unknown, now: number): Greeting | null {
  if (!value || typeof value !== "object") return null;
  const { resident, at, x, z } = value as Partial<Greeting>;
  if ((resident !== "repa" && resident !== "remi") || typeof at !== "number" || !Number.isSafeInteger(at) ||
      at > now + 350 || now - at >= GREETING_DURATION || typeof x !== "number" || typeof z !== "number" ||
      !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const pose = residentAt(resident, at);
  return Math.hypot(x - pose.x, z - pose.z) <= GREETING_RANGE ? { resident, at, x, z } : null;
}

// Deterministic ordering makes simultaneous greetings resolve identically on both screens.
export function preferredGreeting(previous: Greeting | undefined, next: Greeting, now: number) {
  // An offline greeting may have been stamped before the device clock was corrected.
  if (!previous || previous.at > now + 350) return next;
  const slot = Math.floor(next.at / 5200) - Math.floor(previous.at / 5200);
  if (slot !== 0) return slot > 0 ? next : previous;
  const order = next.at - previous.at || next.x - previous.x || next.z - previous.z;
  return order < 0 ? next : previous;
}

export function residentScene(id: ResidentId, now: number, greeting?: Greeting) {
  const pose = residentAt(id, now);
  if (!greeting) return pose;
  const age = now - greeting.at;
  const delay = id === "repa" ? 620 : 120;
  if (age < delay || age >= GREETING_DURATION) return pose;
  const anchor = residentAt(id, greeting.at + delay);
  const returnMs = GREETING_DURATION - 2300;
  const t = Math.max(0, (age - 2300) / returnMs);
  // A seated Repa acknowledges the visitor from his place on the bench.
  if (anchor.action === PLAYER_ANIM.SIT && pose.action === PLAYER_ANIM.SIT)
    return { ...pose, line: age < 2300 ? "응, 안녕." : "" };
  const dx = pose.x - anchor.x, dz = pose.z - anchor.z;
  // The return target can itself be walking. Differentiate the interpolated
  // position so the feet also track the speed when a greeting ends mid-route.
  const vx = dx * 1000 / returnMs + t * pose.speed * Math.sin(pose.ry);
  const vz = dz * 1000 / returnMs + t * pose.speed * Math.cos(pose.ry);
  const speed = t > 0 ? Math.hypot(vx, vz) : 0;
  const face = Math.atan2(greeting.x - anchor.x, greeting.z - anchor.z);
  let action = pose.action;
  if (t === 0) action = anchor.action === PLAYER_ANIM.SIT ? PLAYER_ANIM.SIT : PLAYER_ANIM.WAVE;
  else if (speed > 0.01) action = PLAYER_ANIM.WALK;
  const startHeading = anchor.action === PLAYER_ANIM.SIT ? anchor.ry : face;
  const heading = speed > 0.01 ? Math.atan2(vx, vz) : pose.ry;
  const stops = RESIDENT_STOPS[id];
  const wrapDistance = pose.walkDistance < anchor.walkDistance ? distanceAtStop.get(stops[stops.length - 1])! : 0;
  const greetingSeconds = (age - delay) / 1000;
  let actionSeconds = pose.actionSeconds;
  if (t === 0) actionSeconds = action === PLAYER_ANIM.SIT ? anchor.actionSeconds + greetingSeconds : greetingSeconds;
  return { ...pose, x: anchor.x + dx * t, z: anchor.z + dz * t, speed,
    walkDistance: Math.max(0, wrapDistance + pose.walkDistance - (1 - t) * Math.hypot(dx, dz)),
    actionSeconds,
    ry: startHeading + Math.atan2(Math.sin(heading - startHeading), Math.cos(heading - startHeading)) * t, action,
    line: age < 2300 ? (id === "remi" ? "어, 안녕!" : "응, 안녕.") : "" };
}
