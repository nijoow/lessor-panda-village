"use client";

import { useCallback, useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGraphicsStore } from "@/stores/graphicsStore";

import { FrameQualityMonitor } from "@/domain/rendering/FrameQualityMonitor";

export function useGraphicsMonitor() {
  const monitor = useRef(new FrameQualityMonitor());
  const mode = useGraphicsStore((state) => state.mode);
  const quality = useGraphicsStore((state) => state.quality);
  const dpr = useGraphicsStore((state) => state.dpr);
  const getThree = useThree((state) => state.get);
  const resetMeasurements = useCallback((warmup?: number) => {
    monitor.current.reset(warmup);
    useGraphicsStore.getState().reportMetrics(useGraphicsStore.getInitialState().metrics);
  }, []);

  useEffect(() => {
    useGraphicsStore.getState().restoreMode();
    // Keep the read-only capture API in sync with the in-game settings panel.
    const diagnostics = () => {
      const { mode, quality, dpr, metrics } = useGraphicsStore.getState();
      return { mode, quality, dpr, ...metrics };
    };
    const target = window as Window & {
      __PANDA_GRAPHICS__?: typeof diagnostics;
    };
    target.__PANDA_GRAPHICS__ = diagnostics;
    const onVisibility = () => resetMeasurements();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      delete target.__PANDA_GRAPHICS__;
      resetMeasurements();
    };
  }, [resetMeasurements]);

  useEffect(() => {
    resetMeasurements(5);
  }, [mode, quality, dpr, resetMeasurements]);
  useEffect(() => {
    // Keep counters across all scene/composer passes until the next frame.
    const { gl } = getThree();
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = true;
    };
  }, [getThree]);

  useFrame((state, delta) => {
    const sample = monitor.current.sample(
      delta,
      document.visibilityState === "visible",
    );
    const store = useGraphicsStore.getState();
    if (sample) {
      const { direction, ...timings } = sample;
      const buffer = state.gl.domElement;
      store.reportMetrics({
        ...timings,
        drawCalls: state.gl.info.render.calls,
        triangles: state.gl.info.render.triangles,
        geometries: state.gl.info.memory.geometries,
        textures: state.gl.info.memory.textures,
        width: buffer.width,
        height: buffer.height,
      });
      if (direction < 0) {
        if (store.quality === "high") store.setAutomaticQuality("medium");
        else if (store.quality === "medium") store.setAutomaticQuality("low");
        else store.setAutomaticQuality("low", 0.75);
      } else if (direction > 0) {
        if (store.dpr < 1) store.setAutomaticQuality("low", 1);
        else if (store.quality === "low") store.setAutomaticQuality("medium");
        else if (store.quality === "medium") store.setAutomaticQuality("high");
      }
    }
    state.gl.info.reset();
  }, -100);
}
