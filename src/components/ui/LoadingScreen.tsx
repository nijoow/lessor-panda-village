"use client";

import Image from "next/image";
import { VILLAGE_NAME } from "@/constants/villageBrand";
import { useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

export function LoadingScreen({ progress, onComplete }: { progress: number; onComplete: () => void }) {
  const reduceMotion = useReducedMotion();
  const shown = useRef(0);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const from = shown.current;
    const start = performance.now();
    let frame: number;
    const draw = (now: number) => {
      const t = reduceMotion ? 1 : Math.min(1, Math.max(0, (now - start) / 180));
      const next = Math.round(from + (progress - from) * (1 - (1 - t) ** 2));
      if (shown.current !== next) {
        shown.current = next;
        setDisplay(next);
      }
      if (t < 1) frame = requestAnimationFrame(draw);
      else if (progress === 100) frame = requestAnimationFrame(onComplete);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [progress, reduceMotion, onComplete]);

  return (
    <section className="village-loading" aria-labelledby="loading-title">
      <div className="entry-loading">
        <Image className="loading-walkers" src="/images/village/walkers.webp" alt="" width={140} height={84} />
        <h1 id="loading-title" className="village-wordmark">{VILLAGE_NAME}</h1>
        <div className="entry-progress-label">
          <label htmlFor="entry-progress">마을 불러오는 중</label>
          <span aria-hidden="true">{display}%</span>
        </div>
        <progress id="entry-progress" value={display} max={100} />
      </div>
    </section>
  );
}
