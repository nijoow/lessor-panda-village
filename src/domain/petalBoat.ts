/** Positions along each bank increase downstream. The two posts mark the catch area. */
export const PETAL_TARGET_POSITION = 0.58;
export const PETAL_TARGET_RADIUS = 0.065;
export const PETAL_FLIGHT_MS = 2400;

export type PetalResult = "short" | "caught" | "long";
export type PetalCurrentStrength = "weak" | "medium" | "strong";

export interface PetalRun {
  readonly startPosition: number;
  readonly startedAt: number;
  readonly drift: number;
}

export function getPetalCurrent(nowMs: number) {
  const drift = 0.185 + 0.105 * Math.sin(nowMs / 1250);
  const strength: PetalCurrentStrength =
    drift < 0.145 ? "weak" : drift > 0.22 ? "strong" : "medium";
  return { drift, strength };
}

/** Use the current visible at release for the whole crossing. */
export function createPetalRun(startPosition: number, nowMs: number): PetalRun {
  return { startPosition, startedAt: nowMs, drift: getPetalCurrent(nowMs).drift };
}

export function samplePetalRun(run: PetalRun, nowMs: number) {
  const progress = Math.max(0, Math.min(1, (nowMs - run.startedAt) / PETAL_FLIGHT_MS));
  // Water pushes hardest midstream and slows as the boat approaches the shallows.
  const curve = progress * progress * (3 - 2 * progress);
  const position = run.startPosition + run.drift * curve;
  return { progress, position };
}

export function getPetalResult(run: PetalRun): PetalResult {
  const landing = run.startPosition + run.drift;
  if (landing < PETAL_TARGET_POSITION - PETAL_TARGET_RADIUS) return "short";
  if (landing > PETAL_TARGET_POSITION + PETAL_TARGET_RADIUS) return "long";
  return "caught";
}
