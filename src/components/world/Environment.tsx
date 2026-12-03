"use client";

import { LANTERNS } from "@/constants/world";
import { Lantern } from "./environment/Structures";
import { BambooField } from "./environment/BambooField";
import { StaticScenery } from "./environment/StaticScenery";

// ---------- 메인 환경 컴포넌트 ----------
export const Environment = ({ isNight = false }: { isNight?: boolean }) => {
  return (
    <group>
      {/* 안개는 Scene의 선형 fog가 낮밤 진행도와 함께 관리한다 */}
      <StaticScenery />
      <BambooField />

      {/* 석등만 isNight에 반응 */}
      {LANTERNS.map((l, i) => (
        <Lantern key={i} position={[l.x, 0, l.z]} isNight={isNight} />
      ))}
    </group>
  );
};
