import { create } from "zustand";
import { RIVER_GATE } from "@/constants/world/riverWalk";
import { PASSAGES, isPassage, type PlaceId, type PlaceTarget } from "@/constants/world/places";
import { type WorkshopProp } from "@/constants/world/workshop";
import { useMoveTargetStore } from "./moveTargetStore";
import { useSouvenirs } from "./souvenirStore";

interface Visit {
  placeId: PlaceId;
  arrival: typeof RIVER_GATE;
  sailing: boolean;
  nearby: PlaceTarget | null;
  inspected: WorkshopProp | null;
  setNearby(target: PlaceTarget | null): void;
  interact(): void;
}

export const usePlaceStore = create<Visit>((set, get) => ({
  placeId: "village", arrival: RIVER_GATE, sailing: false, nearby: null, inspected: null,
  setNearby(nearby) {
    if (nearby !== get().nearby) set({ nearby, inspected: null });
  },
  interact() {
    const { nearby, placeId } = get();
    if (!nearby) return;
    if (isPassage(nearby)) {
      const passage = PASSAGES[nearby];
      if (passage.from !== placeId) return;
      useMoveTargetStore.setState({ request: null });
      set({ sailing: nearby === "sail" || nearby === "sailBack", placeId: passage.to, arrival: passage.arrival, nearby: null, inspected: null });
    } else if (placeId === "workshop") {
      if (nearby === "sketch") useSouvenirs.getState().collect("foldingSketch");
      set({ inspected: nearby });
    }
  },
}));
