"use client";

import { useEffect, useState } from "react";
import { VillageGlyph } from "./VillageGlyph";
import { VILLAGE_NAME } from "@/constants/villageBrand";
import { RIVER_GATE } from "@/constants/world/riverWalk";
import { worldFrameState } from "@/runtime/worldFrameState";

/** 중앙 타이틀, 기본 조작 안내와 낮/밤 배너. */
export const VillageHeader = ({ isNight }: { isNight: boolean }) => {
  const [hasMoved, setHasMoved] = useState(false);

  useEffect(() => {
    const position = worldFrameState.player;
    const startX = RIVER_GATE.x;
    const startZ = RIVER_GATE.z;
    const timer = window.setInterval(() => {
      if ((position.x !== 0 || position.z !== 0) && Math.hypot(position.x - startX, position.z - startZ) > 0.8) {
        setHasMoved(true);
        window.clearInterval(timer);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <header className="village-header">
      <div className="hud-surface village-masthead">
        <h1 className="village-wordmark">{VILLAGE_NAME}</h1>
        <span className="day-symbol" role="img" aria-label={isNight ? "밤" : "낮"}>
          <VillageGlyph name={isNight ? "moon" : "sun"} />
        </span>
      </div>
      {!hasMoved && (
        <p className="movement-hint">
          <span className="mouse-guide">WASD 이동 · 드래그로 둘러보기</span>
          <span className="touch-guide">바닥을 눌러 걷기 · 드래그로 둘러보기</span>
        </p>
      )}
    </header>
  );
};
