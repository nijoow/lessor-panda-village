"use client";

import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useProgress } from "@react-three/drei";
import Image from "next/image";
import { VILLAGE_NAME } from "@/constants/villageBrand";
import { useEffect, useState } from "react";

export const LoadingScreen = ({ ready }: { ready: boolean }) => {
  const progress = useProgress((state) => state.progress);
  const [displayedProgress, setDisplayedProgress] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const reduceMotion = useReducedMotion();
  // LoadingManager는 새 파일 묶음이 시작될 때 비율을 다시 계산한다.
  // 한 번의 입장에서는 표시값을 유지하고, 실제 장면 준비 후에만 완료한다.
  const nextProgress = ready
    ? 100
    : Math.min(
        99,
        Math.max(0, Math.round(Number.isFinite(progress) ? progress : 0)),
      );
  if (nextProgress > displayedProgress) setDisplayedProgress(nextProgress);

  useEffect(() => {
    if (!ready) return;
    // 완료값을 한 번 그린 뒤 기존 페이드아웃으로 입장한다.
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => setDismissed(true));
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
    };
  }, [ready]);

  return (
    <AnimatePresence>
      {!dismissed && (
        <motion.div
          key="loader"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.3 } }}
          className="village-loading"
        >
          <div>
            <Image className="loading-walkers" src="/images/village/walkers.webp" alt="" width={140} height={84} />
            <h2 className="village-wordmark">{VILLAGE_NAME}</h2>
            <label htmlFor="entry-progress">마을 불러오는 중 <span>{displayedProgress}%</span></label>
            <progress id="entry-progress" value={displayedProgress} max={100} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
