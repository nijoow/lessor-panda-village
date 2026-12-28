import { create } from "zustand";
import type { PhotoView } from "@/constants/world/photoViews";

interface PhotoState {
  view: PhotoView | null;
  waving: boolean;
  capture: (() => Promise<Blob>) | null;
  select: (view: PhotoView | null) => void;
}

export const usePhotoStore = create<PhotoState>((set) => ({
  view: null,
  waving: false,
  capture: null,
  select: (view) => set(state => state.view === view ? state : { view, capture: null, waving: false }),
}));

export const photoActive = (state: PhotoState) => state.view !== null;
