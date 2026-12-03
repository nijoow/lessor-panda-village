"use client";

import { useEffect, useRef, useState } from "react";
import {
  GRASS_PATCHES,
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
  return !window.matchMedia("(max-width: 650px)").matches;
}

/** 월드 배치와 방문객 위치를 표시하는 미니맵. */
export const Minimap = () => {
  const [open, setOpen] = useState(initialMapOpen);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backgroundRef = useRef<HTMLCanvasElement | null>(null);
  const requestMove = useMoveTargetStore((state) => state.requestMove);
  const board = NOTICE_BOARDS[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!open || !canvas) return;
    const ctx = canvas.getContext("2d")!;
    const bg = (backgroundRef.current ??= drawBackground());
    const playerPos = worldFrameState.player;
    let raf = 0;
    let lastFrame = -Infinity;

    const render = (time: number) => {
      raf = requestAnimationFrame(render);
      if (time - lastFrame < 100) return;
      lastFrame = time;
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
    >
      <button type="button" className="map-toggle" aria-expanded={open} aria-controls="village-map"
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
        <VillageGlyph name="map" /> 지도
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      <div id="village-map" hidden={!open}>
        <div className="px-1">
          <canvas
            ref={canvasRef}
            width={MAP_W}
            height={MAP_H}
            role="img"
            aria-label="마을 지도. 빨간 화살표는 내 위치, 표지판은 방명록 게시판이야."
            className="block h-auto w-full rounded-sm"
          />
        </div>
        {board && (
          <button
            type="button"
            onClick={() => {
              // 게시판 앞쪽, 충돌 상자 바깥이면서 상호작용 범위 안쪽.
              const distance = board.range * 0.75;
              requestMove(
                board.x + Math.sin(board.rotation) * distance,
                board.z + Math.cos(board.rotation) * distance,
              );
            }}
            className="minimap-link"
          >
            게시판으로 이동
          </button>
        )}
      </div>
    </div>
  );
};
