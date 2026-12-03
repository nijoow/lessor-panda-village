"use client";

import { create } from "zustand";
import {
  GRAPHICS_PRESETS,
  isGraphicsMode,
  type GraphicsMode,
  type GraphicsQuality,
} from "@/constants/rendering";

const STORAGE_KEY = "panda-graphics-v1";

export interface GraphicsMetrics {
  frameMs: number;
  p95FrameMs: number;
  fps: number;
  samples: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  width: number;
  height: number;
}

interface GraphicsState {
  mode: GraphicsMode;
  quality: GraphicsQuality;
  dpr: number;
  metrics: GraphicsMetrics;
  setMode: (mode: GraphicsMode) => void;
  restoreMode: () => void;
  setAutomaticQuality: (quality: GraphicsQuality, dpr?: number) => void;
  reportMetrics: (metrics: GraphicsMetrics) => void;
}

export const useGraphicsStore = create<GraphicsState>((set, get) => ({
  mode: "auto",
  quality: "low",
  dpr: 1,
  metrics: {
    frameMs: 0,
    p95FrameMs: 0,
    fps: 0,
    samples: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    width: 0,
    height: 0,
  },
  setMode: (mode) => {
    const quality = mode === "auto" ? "low" : mode;
    set({ mode, quality, dpr: GRAPHICS_PRESETS[quality].dpr });
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /* Private browsing may disable storage. */
    }
  },
  restoreMode: () => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (isGraphicsMode(stored)) get().setMode(stored);
    } catch {
      /* Storage is optional; retain the current quality when it is unavailable. */
    }
  },
  setAutomaticQuality: (quality, dpr = GRAPHICS_PRESETS[quality].dpr) => {
    if (get().mode === "auto") set({ quality, dpr });
  },
  reportMetrics: (metrics) => set({ metrics }),
}));
