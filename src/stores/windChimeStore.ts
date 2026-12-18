import { create } from "zustand";
import { recentDecorations, type Decoration } from "@/domain/windChime";
import { writeChimeCache } from "@/lib/windChime";

interface WindChimeState {
  nearby: boolean;
  isOpen: boolean;
  recent: Decoration[];
  strikes: number;
  setNearby: (nearby: boolean) => void;
  open: () => void;
  close: () => void;
  merge: (entries: Decoration[]) => void;
  strike: () => void;
}

export const useWindChimeStore = create<WindChimeState>((set, get) => ({
  nearby: false, isOpen: false, recent: [], strikes: 0,
  setNearby: nearby => {
    if (get().nearby !== nearby) set({ nearby, ...(!nearby && { isOpen: false }) });
  },
  open: () => { if (get().nearby) set({ isOpen: true }); },
  close: () => set({ isOpen: false }),
  merge: entries => {
    const recent = recentDecorations([...get().recent, ...entries]);
    writeChimeCache(recent);
    set({ recent });
  },
  strike: () => set(state => ({ strikes: state.strikes + 1 })),
}));
