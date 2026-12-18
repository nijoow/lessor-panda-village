"use client";

import { useEffect, useState } from "react";
import { getPetalCurrent } from "@/domain/petalBoat";
import { usePetalBoatStore } from "@/stores/petalBoatStore";
import { VillageGlyph } from "./VillageGlyph";

const CURRENT_LABEL = { weak: "잔잔", medium: "보통", strong: "거셈" } as const;
const RESULT_LABEL = {
  caught: "꽃바구니에 쏙 들어갔어!",
  short: "바구니에 못 미쳤어. 조금 더 하류에서 띄워 봐.",
  long: "바구니를 지나쳤어. 조금 더 상류에서 띄워 봐.",
} as const;

export function PetalBoatPrompt({ onLaunch }: { onLaunch: () => void }) {
  const run = usePetalBoatStore(s => s.run);
  const result = usePetalBoatStore(s => s.result);
  const bank = usePetalBoatStore(s => {
    const p = s.launchPosition ?? 0.5;
    return p < 1 / 3 ? "상류" : p > 2 / 3 ? "하류" : "가운데";
  });
  const [current, setCurrent] = useState(() => getPetalCurrent(performance.now()).strength);
  useEffect(() => {
    if (run) return;
    const update = () => setCurrent(getPetalCurrent(performance.now()).strength);
    const timer = window.setInterval(update, 150);
    return () => window.clearInterval(timer);
  }, [run]);

  return (
    <section aria-label="꽃잎 배 나루" className="hud-surface petal-prompt">
      <div className="petal-heading">
        <VillageGlyph name="boat" /><h2>꽃잎 배 나루</h2>
        {!run && <span>{bank} · 물살 {CURRENT_LABEL[current]}</span>}
      </div>
      <p role="status">{run ? "꽃잎 배가 강을 건너고 있어." : result ? RESULT_LABEL[result] : "물살이 셀수록 상류에서 띄워야 건너편 꽃바구니에 닿아."}</p>
      {!run && <p>부두를 따라 걸으면 출발 위치가 바뀌어.</p>}
      <button type="button" disabled={!!run} onClick={onLaunch} className="hud-action petal-launch">
        {!run && <kbd className="mouse-guide" aria-hidden="true">E</kbd>}
        {run ? "건너가는 중…" : result ? "다시 띄우기" : "꽃잎 배 띄우기"}
      </button>
    </section>
  );
}
