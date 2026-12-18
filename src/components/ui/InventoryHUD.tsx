"use client";

import { useEffect, useRef, useState } from "react";
import { SOUVENIRS, SOUVENIR_IDS, type SouvenirId } from "@/domain/souvenirs";
import { useSouvenirs } from "@/stores/souvenirStore";
import { useHarvestStore } from "@/stores/harvestStore";
import { VillageGlyph } from "./VillageGlyph";
import { SouvenirIllustration } from "./SouvenirIllustration";

export const InventoryHUD = () => {
  const bamboo = useHarvestStore(s => s.bambooCount);
  const { owned, latest, restore } = useSouvenirs();
  const [open, setOpen] = useState(false);
  const [hiddenToast, setHiddenToast] = useState<SouvenirId | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    restore();
    window.addEventListener("storage", restore);
    return () => window.removeEventListener("storage", restore);
  }, [restore]);
  useEffect(() => {
    if (!latest) return;
    const timer = setTimeout(() => setHiddenToast(latest), 4000);
    return () => clearTimeout(timer);
  }, [latest]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !dock.current?.contains(event.target)) setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("focusin", outside);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("focusin", outside);
    };
  }, [open]);
  return <div className="inventory-dock" ref={dock} onKeyDown={e => {
    if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); }
  }}>
    <button type="button" className="inventory-count utility-segment" ref={trigger} aria-label="산책 가방"
      aria-expanded={open} aria-controls="village-bag" onClick={() => setOpen(!open)}>
      <VillageGlyph name="bag" /><span className="bag-label">가방</span>
    </button>
    {open && <section id="village-bag" className="collection-sheet hud-surface" aria-label="산책 가방">
      <div className="collection-heading">
        <h2>산책 가방</h2>
        <p className="bag-bamboo"><VillageGlyph name="bamboo" />대나무 <strong>{bamboo}</strong></p>
      </div>
      <h3>기념품 <span>{owned.length} / {SOUVENIR_IDS.length}</span></h3>
      <ul>{SOUVENIR_IDS.map(id => {
        const item = SOUVENIRS[id];
        const found = owned.includes(id);
        return <li key={id} className={found ? undefined : "missing-keepsake"}>
          <div className="keepsake-mark"><SouvenirIllustration id={id} /></div>
          <div>
            {found && id === "foldingSketch" ? <details className="folding-sketch">
              <summary>{item.name} 펼쳐 보기</summary>
              <SouvenirIllustration id={id} />
              <p>{item.description}</p>
            </details> : <>
              <strong>{item.name}</strong>
              <small>{found ? item.description : <><span className="sr-only">미발견. </span>{item.hint}</>}</small>
            </>}
          </div>
        </li>;
      })}</ul>
    </section>}
    <div role="status" aria-live="polite" className="bag-notice">
      {latest && latest !== hiddenToast && !open && <span><SouvenirIllustration id={latest}/>{SOUVENIRS[latest].name} 획득</span>}
    </div>
  </div>;
};
