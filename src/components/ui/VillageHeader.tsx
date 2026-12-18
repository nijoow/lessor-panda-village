"use client";

import { useZoneStore } from "@/stores/zoneStore";
import { VillageGlyph } from "./VillageGlyph";
import { VILLAGE_NAME } from "@/constants/villageBrand";
import { type PlaceId } from "@/constants/world/places";

interface VillageHeaderProps {
  isNight: boolean;
  place?: PlaceId;
}

const PLACE_TITLES: Partial<Record<PlaceId, string>> = {
  workshop: "강 건너 작은 작업실",
  marsh: "반딧불 습지",
};

/** 중앙 타이틀, 기본 조작 안내와 낮/밤·장소 표기. */
export const VillageHeader = ({ isNight, place = "village" }: VillageHeaderProps) => {
  const hasMoved = useZoneStore(s => s.hasWalked);
  const zoneName = useZoneStore(s =>
    s.currentZoneId === "workshop" || s.currentZoneId === "marsh" ? null : s.currentZoneName
  );
  const placeTitle = PLACE_TITLES[place];

  return (
    <header data-light={isNight ? "night" : "day"} className={`village-header${placeTitle ? " village-header--place" : ""}`}>
      {placeTitle ? (
        <>
          <div className="village-eyebrow">
            <span className="village-signature">{VILLAGE_NAME}</span>
            <span className="day-symbol" role="img" aria-label={isNight ? "밤" : "낮"}>
              <VillageGlyph name={isNight ? "moon" : "sun"} />
            </span>
          </div>
          <h1 className="village-wordmark village-place-title">
            <span className="village-title-rule" aria-hidden="true">—</span>
            <span>{placeTitle}</span>
            <span className="village-title-rule" aria-hidden="true">—</span>
          </h1>
        </>
      ) : (
        <div className="village-masthead">
          <h1 className="village-wordmark village-signature">{VILLAGE_NAME}</h1>
          <span className="day-symbol" role="img" aria-label={isNight ? "밤" : "낮"}>
            <VillageGlyph name={isNight ? "moon" : "sun"} />
          </span>
        </div>
      )}
      {!hasMoved && place === "village" && (
        <p className="movement-hint">
          <span className="mouse-guide">WASD 이동 · 드래그로 둘러보기</span>
          <span className="touch-guide">바닥을 눌러 걷기<span className="extended-hint"> · 드래그로 둘러보기</span></span>
        </p>
      )}
      {hasMoved && place === "village" && <p className="mobile-zone movement-hint" role="status">{zoneName}</p>}
    </header>
  );
};
