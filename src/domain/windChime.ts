import { WIND_CHIME } from "@/constants/world/village";

// A shared push on the petals and the eave bell. The onset varies within
// each window, leaving at least 15 seconds between crests.
function gustAge(seconds: number) {
  const window = Math.floor(seconds / 26);
  const onset = 5 + 5.5 * (1 + Math.sin(window * 2.4));
  return seconds - 26 * window - onset;
}

export function villageGust(seconds: number) {
  const age = gustAge(seconds);
  return age < 0 || age >= 3 ? 0 : Math.sin(Math.PI * age / 3) ** 2;
}

const impactTime = 0.7;

// The breeze catches the hanging leaf first. The pendulum reaches the lip
// once, then rebounds in a progressively smaller arc.
export function bellRecoil(seconds: number) {
  const dt = Math.max(0, gustAge(seconds) - impactTime);
  return Math.sin(dt * 7) * Math.exp(-dt * 1.15);
}

export function pendulumAngle(seconds: number) {
  const age = gustAge(seconds);
  const idle = Math.sin(seconds * 2.3) * 0.04;
  if (age <= 0) return idle;
  if (age < impactTime) {
    const t = age / impactTime;
    return idle + (0.43 - idle) * t * t * (3 - 2 * t);
  }
  const dt = age - impactTime;
  const damping = Math.exp(-dt * 1.65);
  return 0.43 * Math.cos(7 * dt) * damping + idle * (1 - damping);
}

export function bellStrike(previous: number, now: number) {
  // Don't replay missed gusts when a hidden tab resumes or a place remounts.
  const age = gustAge(now);
  return now - previous <= 0.25 && age >= impactTime && age - (now - previous) < impactTime;
}

export function bellVolume(x: number, z: number) {
  const distance = Math.hypot(x - WIND_CHIME.x, z - WIND_CHIME.z);
  const t = Math.min(1, Math.max(0, (distance - 2) / (WIND_CHIME.audibleRadius - 2)));
  return 0.62 * (1 - t * t * (3 - 2 * t));
}
