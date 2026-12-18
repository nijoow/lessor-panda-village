"use client";

import { useEffect, useRef, useState } from "react";
import {
  GRASS_PATCHES, STONE_PATHS,
  DIRT_PATCHES,
  COLLISION_PONDS, RIVER_STRIPS,
  HOUSES,
  TREES,
  BAMBOO,
  FENCES,
  BRIDGES,
  WORLD_BOUNDS,
  WORLD_SIZE,
  NOTICE_BOARDS,
} from "@/constants/world";
import { PETAL_LANDING_CENTER } from "@/constants/world/petalLanding";
import { VILLAGE_QUAY } from "@/constants/world/marsh";
import { WORKSHOP_YARD } from "@/constants/world/workshop";
import { WIND_CHIME } from "@/constants/world/village";
import { RIVER_BENCH } from "@/constants/world/riverWalk";
import { WIND_SUMMIT } from "@/constants/world/windPass";
import { VillageGlyph } from "./VillageGlyph";
import { worldFrameState } from "@/runtime/worldFrameState";
import { useMoveTargetStore } from "@/stores/moveTargetStore";

// 월드가 정사각형이 아니므로 캔버스도 같은 비율로 잡는다.
// 두 축의 축척이 같아야 거리와 방향이 왜곡되지 않는다.
const MAP_W = 148; // 캔버스 px
const SCALE = MAP_W / WORLD_SIZE.width; // px per world unit
const MAP_H = Math.round(WORLD_SIZE.depth * SCALE);

const toMapX = (x: number) => (x - WORLD_BOUNDS.minX) * SCALE;
const toMapZ = (z: number) => (z - WORLD_BOUNDS.minZ) * SCALE;
const toMapLen = (v: number) => v * SCALE;
const toPctX = (x: number) => ((x - WORLD_BOUNDS.minX) / WORLD_SIZE.width) * 100;
const toPctZ = (z: number) => ((z - WORLD_BOUNDS.minZ) / WORLD_SIZE.depth) * 100;

interface MinimapDestination {
  id: string;
  label: string;
  ariaLabel: string;
  color: string;
  pinX: number;
  pinZ: number;
  offsetX: number;
  offsetY: number;
  targetX: number;
  targetZ: number;
}

const buildDestinations = (): MinimapDestination[] => {
  const board = NOTICE_BOARDS[0];
  const list: MinimapDestination[] = [
    {
      id: "petal",
      label: "꽃잎 배 나루",
      ariaLabel: "꽃잎 배 나루로 이동",
      color: "#f49cb8",
      pinX: PETAL_LANDING_CENTER.x,
      pinZ: PETAL_LANDING_CENTER.z,
      offsetX: 4,
      offsetY: 5,
      targetX: PETAL_LANDING_CENTER.x,
      targetZ: PETAL_LANDING_CENTER.z,
    },
    {
      id: "ferry",
      label: "저녁 나루",
      ariaLabel: "저녁 나루로 이동",
      color: "#f2c46d",
      pinX: VILLAGE_QUAY.x,
      pinZ: VILLAGE_QUAY.z,
      offsetX: -4,
      offsetY: -5,
      targetX: VILLAGE_QUAY.x,
      targetZ: VILLAGE_QUAY.z,
    },
  ];
  if (board) {
    // 게시판 앞쪽, 충돌 상자 바깥이면서 상호작용 범위 안쪽.
    const distance = board.range * 0.75;
    list.push({
      id: "board",
      label: "방명록 게시판",
      ariaLabel: "방명록 게시판으로 이동",
      color: "#fff1be",
      pinX: board.x,
      pinZ: board.z,
      offsetX: 0,
      offsetY: 0,
      targetX: board.x + Math.sin(board.rotation) * distance,
      targetZ: board.z + Math.cos(board.rotation) * distance,
    });
  }
  return list;
};

const MINIMAP_DESTINATIONS = buildDestinations();

// Keep the compact map legible. Additional walks start from the list only.
const GUIDE_DESTINATIONS = [
  ...MINIMAP_DESTINATIONS,
  { id: "bench", label: "강가 벤치", color: "#efc39a", targetX: RIVER_BENCH.x, targetZ: RIVER_BENCH.z - 1.6 },
  { id: "workshop", label: "작은 작업실", color: "#e9a088", targetX: WORKSHOP_YARD.x, targetZ: WORKSHOP_YARD.z },
  { id: "summit", label: "대숲 고개", color: "#acd499", targetX: WIND_SUMMIT.x, targetZ: WIND_SUMMIT.z },
  { id: "chime", label: "처마 바람종", color: "#a2d8da", targetX: WIND_CHIME.x, targetZ: WIND_CHIME.z + 1.8 },
];

// 존 데이터에서 정적 배경을 오프스크린 캔버스에 1회 렌더
const drawBackground = () => {
  const c = document.createElement("canvas");
  c.width = MAP_W;
  c.height = MAP_H;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#c0cf93";
  ctx.fillRect(0, 0, MAP_W, MAP_H);

  for (const g of GRASS_PATCHES) {
    ctx.fillStyle = g.color;
    ctx.globalAlpha = g.opacity * 0.8;
    ctx.fillRect(
      toMapX(g.x - g.width / 2),
      toMapZ(g.z - g.depth / 2),
      toMapLen(g.width),
      toMapLen(g.depth),
    );
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#bda17a";
  for (const d of DIRT_PATCHES) {
    ctx.beginPath();
    ctx.arc(toMapX(d.x), toMapZ(d.z), Math.max(1.5, toMapLen(d.radius)), 0, 7);
    ctx.fill();
  }

  ctx.strokeStyle = "#846e51";
  ctx.lineCap = "round";
  for (const { start, end, width = 2 } of STONE_PATHS) {
    ctx.lineWidth = Math.max(1, toMapLen(width));
    ctx.beginPath();
    ctx.moveTo(toMapX(start[0]), toMapZ(start[1]));
    ctx.lineTo(toMapX(end[0]), toMapZ(end[1]));
    ctx.stroke();
  }
  const summitX = toMapX(WIND_SUMMIT.x), summitZ = toMapZ(WIND_SUMMIT.z);
  ctx.fillStyle = "#455833";
  ctx.beginPath();
  ctx.moveTo(summitX, summitZ - 3);
  ctx.lineTo(summitX + 3, summitZ + 2);
  ctx.lineTo(summitX - 3, summitZ + 2);
  ctx.fill();

  // 물가 윤곽
  ctx.fillStyle = "#80b7bb";
  for (const strip of [...COLLISION_PONDS, ...RIVER_STRIPS]) {
    ctx.beginPath();
    strip.corners.forEach((p, i) => {
      if (i === 0) ctx.moveTo(toMapX(p.x), toMapZ(p.z));
      else ctx.lineTo(toMapX(p.x), toMapZ(p.z));
    });
    ctx.closePath();
    ctx.fill();
  }

  // 다리
  ctx.fillStyle = "#9a6f4b";
  for (const b of BRIDGES) {
    ctx.save();
    ctx.translate(toMapX(b.x), toMapZ(b.z));
    ctx.rotate(b.rotation);
    ctx.fillRect(
      -toMapLen(b.length / 2),
      -toMapLen(b.width / 2 + 0.6),
      toMapLen(b.length),
      toMapLen(b.width + 1.2),
    );
    ctx.restore();
  }

  // 울타리
  ctx.strokeStyle = "#c8a96a";
  ctx.lineWidth = 1;
  for (const f of FENCES) {
    const seg = (line: number[], axis: "x" | "z", at: number) => {
      if (!line.length) return;
      const from = Math.min(...line) - 1;
      const to = Math.max(...line) + 1;
      ctx.beginPath();
      if (axis === "z") {
        ctx.moveTo(toMapX(from), toMapZ(at));
        ctx.lineTo(toMapX(to), toMapZ(at));
      } else {
        ctx.moveTo(toMapX(at), toMapZ(from));
        ctx.lineTo(toMapX(at), toMapZ(to));
      }
      ctx.stroke();
    };
    seg(f.lines.south, "z", f.dist);
    seg(f.lines.north, "z", -f.dist);
    seg(f.lines.west, "x", -f.dist);
    seg(f.lines.east, "x", f.dist);
  }

  // 집
  ctx.fillStyle = "#8d6543";
  for (const h of HOUSES) {
    ctx.fillRect(
      toMapX(h.box.minX),
      toMapZ(h.box.minZ),
      toMapLen(h.box.maxX - h.box.minX),
      toMapLen(h.box.maxZ - h.box.minZ),
    );
  }

  // 나무·대나무 점
  ctx.fillStyle = "#3e7d3a";
  for (const t of TREES) {
    ctx.fillRect(toMapX(t.x) - 1, toMapZ(t.z) - 1, 2, 2);
  }
  ctx.fillStyle = "#4c9c45";
  for (const b of BAMBOO) {
    ctx.fillRect(toMapX(b.x) - 0.5, toMapZ(b.z) - 0.5, 1, 1);
  }

  // 게시판은 작은 표지판 모양으로 표시한다.
  for (const board of NOTICE_BOARDS) {
    const x = toMapX(board.x);
    const z = toMapZ(board.z);
    ctx.fillStyle = "#fff7d9";
    ctx.strokeStyle = "#744729";
    ctx.lineWidth = 1;
    ctx.fillRect(x - 3.5, z - 3.5, 7, 5);
    ctx.strokeRect(x - 3.5, z - 3.5, 7, 5);
    ctx.beginPath();
    ctx.moveTo(x, z + 1.5);
    ctx.lineTo(x, z + 4);
    ctx.stroke();
  }
  const landingX = toMapX(PETAL_LANDING_CENTER.x);
  const landingZ = toMapZ(PETAL_LANDING_CENTER.z);
  ctx.beginPath();
  ctx.moveTo(landingX, landingZ - 3.5);
  ctx.quadraticCurveTo(landingX + 7, landingZ, landingX, landingZ + 3);
  ctx.quadraticCurveTo(landingX - 7, landingZ, landingX, landingZ - 3.5);
  ctx.fillStyle = "#f7bbcd";
  ctx.strokeStyle = "#754852";
  ctx.lineWidth = 1;
  ctx.fill();
  ctx.stroke();

  const quayX = toMapX(VILLAGE_QUAY.x);
  const quayZ = toMapZ(VILLAGE_QUAY.z);
  ctx.beginPath();
  ctx.arc(quayX, quayZ, 2.8, 0, Math.PI * 2);
  ctx.fillStyle = "#f2c46d";
  ctx.strokeStyle = "#5f4120";
  ctx.lineWidth = 1;
  ctx.fill();
  ctx.stroke();
  return c;
};

const MAP_PREFERENCE = "panda-village:minimap-open";

function initialMapOpen() {
  if (typeof window === "undefined") return false;
  try {
    const saved = window.localStorage.getItem(MAP_PREFERENCE);
    if (saved === "open" || saved === "closed") return saved === "open";
  } catch {
    // Private browsing can still use the map during this visit.
  }
  return !window.matchMedia("(max-width: 740px)").matches;
}

/** 월드 배치와 방문객 위치를 표시하는 미니맵. */
export const Minimap = () => {
  const [open, setOpen] = useState(initialMapOpen);
  const [guideOpen, setGuideOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backgroundRef = useRef<HTMLCanvasElement | null>(null);
  const requestMove = useMoveTargetStore((state) => state.requestMove);

  function walkTo(x: number, z: number) {
    requestMove(x, z);
    setGuideOpen(false);
    if (window.matchMedia("(max-width: 740px)").matches) setOpen(false);
    toggleRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open) return;
    const dismissForTools = (event: Event) => {
      if (window.matchMedia("(max-width: 740px)").matches &&
          event.target instanceof Element && event.target.closest(".village-tools")) {
        setOpen(false);
      }
    };
    document.addEventListener("focusin", dismissForTools);
    document.addEventListener("pointerdown", dismissForTools);
    return () => {
      document.removeEventListener("focusin", dismissForTools);
      document.removeEventListener("pointerdown", dismissForTools);
    };
  }, [open]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!open || !canvas) return;
    const ctx = canvas.getContext("2d")!;
    const bg = (backgroundRef.current ??= drawBackground());
    const playerPos = worldFrameState.player;
    let raf = 0;
    let lastFrame = -Infinity;
    let x = NaN, z = NaN, ry = NaN;

    const render = (time: number) => {
      raf = requestAnimationFrame(render);
      if (time - lastFrame < 100) return;
      lastFrame = time;
      if (playerPos.x === x && playerPos.z === z && playerPos.ry === ry) return;
      ({ x, z, ry } = playerPos);
      ctx.clearRect(0, 0, MAP_W, MAP_H);
      ctx.drawImage(bg, 0, 0);
      // 플레이어 방향 화살표
      ctx.save();
      ctx.translate(toMapX(playerPos.x), toMapZ(playerPos.z));
      // 월드 +z(ry=0 방향)가 맵에서는 아래쪽
      ctx.rotate(Math.PI - playerPos.ry);
      ctx.fillStyle = "#bd4828";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -4.6);
      ctx.lineTo(3.4, 3.6);
      ctx.lineTo(0, 1.8);
      ctx.lineTo(-3.4, 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [open]);

  return (
    <div
      className="hud-surface minimap-dock"
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          toggleRef.current?.focus();
        }
      }}
    >
      <button ref={toggleRef} type="button" className="map-toggle" aria-expanded={open} aria-controls="village-map"
        aria-label={open ? "마을 지도 접기" : "마을 지도 펼치기"}
        onClick={() => {
          const next = !open;
          setOpen(next);
          try {
            window.localStorage.setItem(MAP_PREFERENCE, next ? "open" : "closed");
          } catch {
            // Keep the current visit's choice if storage is unavailable.
          }
        }}>
        <VillageGlyph name="map" /> <span>지도</span>
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      <div id="village-map" hidden={!open}>
        <div className="minimap-stage">
          <canvas
            ref={canvasRef}
            width={MAP_W}
            height={MAP_H}
            role="img"
            aria-label="마을 지도. 빨간 화살표는 내 위치, 분홍 핀은 꽃잎 배 나루, 노란 핀은 저녁 나루, 크림색 핀은 방명록 게시판이야."
            className="block h-auto w-full rounded-sm"
          />
          {MINIMAP_DESTINATIONS.map((dest) => (
            <button
              key={dest.id}
              type="button"
              className="minimap-pin"
              data-destination={dest.id}
              style={{
                left: `${toPctX(dest.pinX)}%`,
                top: `${toPctZ(dest.pinZ)}%`,
                transform: `translate(calc(-50% + ${dest.offsetX}px), calc(-50% + ${dest.offsetY}px))`,
              }}
              aria-label={dest.ariaLabel}
              onClick={() => walkTo(dest.targetX, dest.targetZ)}
            >
              <span
                className="minimap-pin-dot"
                style={{ backgroundColor: dest.color }}
                aria-hidden="true"
              />
              <span className="minimap-pin-tip" aria-hidden="true">
                {dest.label}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="minimap-guide-toggle"
          aria-expanded={guideOpen}
          aria-controls="minimap-guide-list"
          onClick={() => setGuideOpen((prev) => !prev)}
        >
          <span>길 안내</span>
          <span aria-hidden="true">{guideOpen ? "−" : "+"}</span>
        </button>
        <div id="minimap-guide-list" className="minimap-guide-list" hidden={!guideOpen}>
          {GUIDE_DESTINATIONS.map((dest) => (
            <button
              key={dest.id}
              type="button"
              className="minimap-link"
              aria-label={`길 안내 · ${dest.label}`}
              onClick={() => walkTo(dest.targetX, dest.targetZ)}
            >
              <span
                className="minimap-dot"
                style={{ backgroundColor: dest.color }}
                aria-hidden="true"
              />
              <span>{dest.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
