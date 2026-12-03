"use client";

import { useState } from "react";
import { useGraphicsStore } from "@/stores/graphicsStore";
import { GRAPHICS_MODE_LABELS, isGraphicsMode } from "@/constants/rendering";

function PerformanceReadout() {
  const metrics = useGraphicsStore(state => state.metrics);
  const quality = useGraphicsStore(state => state.quality);
  const dpr = useGraphicsStore(state => state.dpr);
  if (metrics.samples === 0) return <p className="py-2 text-sm">측정 중…</p>;
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 py-2 text-xs tabular-nums [&_dd]:text-right">
      <dt>FPS</dt><dd>{metrics.fps.toFixed(1)}</dd>
      <dt>평균 프레임</dt><dd>{metrics.frameMs.toFixed(1)} ms</dd>
      <dt>프레임 시간 p95</dt><dd>{metrics.p95FrameMs.toFixed(1)} ms</dd>
      <dt>측정 프레임</dt><dd>{metrics.samples}</dd>
      <dt>드로콜</dt><dd>{metrics.drawCalls.toLocaleString("ko-KR")}</dd>
      <dt>삼각형</dt><dd>{metrics.triangles.toLocaleString("ko-KR")}</dd>
      <dt>렌더 해상도</dt><dd>{metrics.width} × {metrics.height}</dd>
      <dt>화질 · DPR</dt><dd>{GRAPHICS_MODE_LABELS[quality]} · {dpr}</dd>
    </dl>
  );
}

export function GraphicsSettings() {
  const [showPerformance, setShowPerformance] = useState(false);
  const mode = useGraphicsStore((state) => state.mode);
  const setMode = useGraphicsStore((state) => state.setMode);
  return <>
    <label className="hud-row">
      <span>화질</span>
      <select
        aria-label="그래픽 화질"
        value={mode}
        onChange={(event) => {
          const value = event.target.value;
          if (isGraphicsMode(value)) setMode(value);
        }}
        className="min-h-11 min-w-24 bg-transparent px-2"
      >
        {Object.entries(GRAPHICS_MODE_LABELS).map(([value, label]) => (
          <option key={value} value={value} className="bg-[#fffaf0] text-[#284536]">
            {label}
          </option>
        ))}
      </select>
    </label>
    <button type="button" className="hud-row" aria-expanded={showPerformance}
      aria-controls="graphics-performance" onClick={() => setShowPerformance(value => !value)}>
      성능 보기 <span aria-hidden="true">{showPerformance ? "−" : "+"}</span>
    </button>
    <div id="graphics-performance" hidden={!showPerformance} className="px-2">
      {showPerformance && <PerformanceReadout />}
    </div>
  </>;
}
