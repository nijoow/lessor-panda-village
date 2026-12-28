import { create } from "zustand";
import {
  createPetalRun,
  getPetalResult,
  PETAL_FLIGHT_MS,
  type PetalResult,
  type PetalRun,
} from "@/domain/petalBoat";
import { useSouvenirs } from "@/stores/souvenirStore";

interface PetalBoatState {
  launchPosition: number | null;
  run: PetalRun | null;
  lastRun: PetalRun | null;
  result: PetalResult | null;
  setLaunchPosition(position: number | null): void;
  launch(nowMs: number): boolean;
  advance(nowMs: number): void;
  reset(): void;
}

const emptyVisit = { launchPosition: null, run: null, lastRun: null, result: null };

export const usePetalBoatStore = create<PetalBoatState>((set, get) => ({
  ...emptyVisit,
  setLaunchPosition(position) {
    const inRange = position !== null && Number.isFinite(position) && position >= 0 && position <= 1;
    const launchPosition = inRange ? Math.round(position * 1000) / 1000 : null;
    if (launchPosition === get().launchPosition) return;
    if (launchPosition === null) set({ launchPosition, result: null, lastRun: null });
    else set({ launchPosition });
  },
  launch(nowMs) {
    const { launchPosition, run } = get();
    if (launchPosition === null || run || !Number.isFinite(nowMs)) return false;
    set({ run: createPetalRun(launchPosition, nowMs), result: null });
    return true;
  },
  advance(nowMs) {
    const { run, launchPosition } = get();
    if (!run || !Number.isFinite(nowMs) || nowMs < run.startedAt + PETAL_FLIGHT_MS) return;
    const result = getPetalResult(run);
    // A visitor can leave the bank before the boat lands. The catch still counts.
    if (launchPosition === null) set({ run: null });
    else set({ run: null, result, lastRun: run });
    if (result === "caught") useSouvenirs.getState().collect("petalSail");
  },
  reset() {
    set(emptyVisit);
  },
}));
