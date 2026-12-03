"use client";

import { useEffect } from "react";

/** The pointer media query supplies the first hint. A hybrid device follows the last game input. */
export function useVillageInputHints(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    function select(mode: "keys" | "touch") {
      if (root.dataset.villageInput !== mode) root.dataset.villageInput = mode;
    }
    function onPointer(event: PointerEvent) {
      select(event.pointerType === "mouse" ? "keys" : "touch");
    }
    function onKey(event: KeyboardEvent) {
      if (event.isComposing || !event.code || event.code === "Unidentified") return;
      if (event.target instanceof Element && event.target.closest("input,textarea,select,[contenteditable=true]")) return;
      select("keys");
    }
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey, true);
      delete root.dataset.villageInput;
    };
  }, [active]);
}
