"use client";

import { useEffect, useState } from "react";
import { useProgress } from "@react-three/drei";
import { ENTRY_ASSETS } from "@/constants/villageEntryAssets";

// The manager reports embedded textures, optional residents and sometimes the
// same GLB twice. Count each required URL once across all its loading batches.
function trackEntryAssets(origin: string, update: (count: number) => void) {
  const pending = new Set(ENTRY_ASSETS.map((url) => new URL(url, origin).href));
  const total = pending.size;
  return (item: string) => {
    if (item.startsWith("blob:") || item.startsWith("data:")) return;
    if (pending.delete(new URL(item, origin).href)) update(total - pending.size);
  };
}

export function useVillageEntryProgress(canvasReady: boolean, worldReady: boolean) {
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    if (worldReady) return;
    const complete = trackEntryAssets(window.location.href, setLoaded);
    return useProgress.subscribe((current, previous) => {
      if (current.loaded > previous.loaded && !current.errors.includes(current.item)) complete(current.item);
    });
  }, [worldReady]);

  // The accepted nickname, WebGL canvas and first playable frame each count
  // as one step alongside the files. A warm cache can reach the frame directly.
  return worldReady ? 100 : Math.round((1 + Number(canvasReady) + loaded) * 100 / (ENTRY_ASSETS.length + 3));
}
