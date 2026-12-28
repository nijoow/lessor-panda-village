"use client";

import { useEffect } from "react";
import { motion } from "framer-motion";
import { usePlaceStore } from "@/stores/placeStore";
import { useZoneStore } from "@/stores/zoneStore";
import { audio } from "@/lib/audio";

/**
 * 존 진입 시 상단에 존 이름을 잠깐 보여주는 테두리 없는 타이포그래피 배너.
 * 작업실·습지에서는 상단 헤더가 장소 이름을 직접 표시하므로 중복 스택 없이 차임만 재생한다.
 */
export const ZoneBanner = () => {
  const place = usePlaceStore((s) => s.placeId);
  const zoneName = useZoneStore((s) => s.currentZoneName);
  const enterCount = useZoneStore((s) => s.enterCount);

  // 존 진입 차임 (최초 스폰 제외)
  useEffect(() => {
    if (enterCount > 1 && zoneName) audio.zoneChime();
  }, [enterCount, zoneName]);

  // 최초 스폰(첫 판정)과 작업실·습지(헤더 통합 표시)에서는 별도 배너를 쌓지 않는다.
  if (place !== "village" || enterCount <= 1 || !zoneName) return null;

  return (
    <div className="zone-toast zone-entry-toast" role="status" aria-live="polite">
      <motion.div
        key={enterCount}
        initial={{ opacity: 0, y: -8 }}
        animate={{
          opacity: [0, 1, 1, 0],
          y: [-8, 0, 0, -5],
        }}
        transition={{
          duration: 2.6,
          times: [0, 0.12, 0.84, 1],
          ease: "easeOut",
        }}
        className="zone-toast-label"
      >
        <span className="village-title-rule" aria-hidden="true">—</span>
        <span>{zoneName}</span>
        <span className="village-title-rule" aria-hidden="true">—</span>
      </motion.div>
    </div>
  );
};
