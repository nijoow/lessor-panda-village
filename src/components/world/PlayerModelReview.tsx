"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { Group } from "three";
import { PLAYER_ANIM, type PlayerAnimType } from "@/constants/playerAnimations";
import { BENCH_SPEC } from "@/constants/world/objects";
import { CURRENT_PLAYER_MODEL, NEUTRAL_REVIEW_MODEL, resolveModelClip, modelBodyOffset, type PlayerModelProfile } from "@/domain/player/modelProfile";
import { usePandaModel, PandaBody } from "./PandaModel";
import { ReviewCandidateBody } from "./ReviewCandidateBody";
import { Bench } from "./environment/Structures";

const ACTIONS = [
  [PLAYER_ANIM.IDLE, "대기"], [PLAYER_ANIM.WALK, "걷기"],
  [PLAYER_ANIM.RUN, "달리기"], [PLAYER_ANIM.SIT, "앉기"],
  [PLAYER_ANIM.WAVE, "인사"], [PLAYER_ANIM.DANCE, "춤"],
] as const;

function ReviewAvatar({ profile, action, sittingAdjustment }: {
  profile: PlayerModelProfile; action: PlayerAnimType; sittingAdjustment: number;
}) {
  const root = useRef<Group>(null!);
  const model = usePandaModel(root, false, profile);
  const { playAction } = model;
  useEffect(() => { playAction(action); }, [playAction, action]);
  return <group ref={root} position={[action === PLAYER_ANIM.SIT ? -BENCH_SPEC.seatOffset : 0, action === PLAYER_ANIM.SIT ? BENCH_SPEC.groupY : 0, 0]} dispose={null}>
    {profile.renderer === "legacy"
      ? <group position={[0, modelBodyOffset(profile, action, sittingAdjustment), 0]}><PandaBody nodes={model.nodes} materials={model.materials} scale={profile.scale} castShadow /></group>
      : <ReviewCandidateBody scene={model.scene} profile={profile} action={action} sittingAdjustment={sittingAdjustment} />}
  </group>;
}

// Isolated from village auth, stores, realtime, broadcasts and persistent world data.
export function PlayerModelReview() {
  const [candidate, setCandidate] = useState(false);
  const [action, setAction] = useState<PlayerAnimType>(PLAYER_ANIM.IDLE);
  const [night, setNight] = useState(false);
  const [sittingAdjustment, setSittingAdjustment] = useState(0);
  const profile = candidate ? NEUTRAL_REVIEW_MODEL : CURRENT_PLAYER_MODEL;
  const clip = resolveModelClip(profile, action);
  return <main className="h-screen bg-stone-100 text-stone-900 flex flex-col">
    <section className="p-4 flex flex-wrap gap-3 items-center" aria-label="로컬 모델 검토">
      <h1 className="font-bold">레파 로컬 모델 검토 · 미채택</h1>
      <label>모델 <select value={profile.id} onChange={event => { setCandidate(event.target.value === "neutral-v2"); setSittingAdjustment(0); }}>
        <option value="current">현재 기본 모델 (28본)</option>
        <option value="neutral-v2">neutral-v2 후보 (15본·최종 복슬 모델 아님)</option>
      </select></label>
      <label>동작 <select value={action} onChange={event => setAction(event.target.value as PlayerAnimType)}>
        {ACTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label><input type="checkbox" checked={night} onChange={event => setNight(event.target.checked)} /> 밤 조명</label>
      <label>앉기 높이 보정 {sittingAdjustment.toFixed(2)}
        <input aria-label="앉기 높이 보정" type="range" min="-2" max="2" step="0.01" value={sittingAdjustment} disabled={action !== PLAYER_ANIM.SIT} onChange={event => setSittingAdjustment(Number(event.target.value))} />
      </label>
      <p role="status">{clip ? `재생 클립: ${clip}` : "미지원 동작: 정지 자세 (리타기팅 안 됨)"}</p>
      <p className="w-full text-sm">마우스로 회전·확대. 키 2.713 기준 비교. 앉기 보정 기본값 0은 미검증이며 자세를 만들지 않습니다. 앉기는 왼쪽 자리 기준. 벤치 좌판 높이 {BENCH_SPEC.groupY + BENCH_SPEC.seatTop} · 실제 마을 낮밤·이동·충돌 검증은 별도입니다.</p>
    </section>
    <div className="flex-1 min-h-0">
      <Canvas shadows camera={{ position: [5, 3.5, 6], fov: 45 }}>
        <color attach="background" args={[night ? "#101d30" : "#e5e3d7"]} />
        <ambientLight intensity={night ? 0.25 : 1.2} />
        <directionalLight castShadow position={[4, 7, 4]} intensity={night ? 0.7 : 2.5} color={night ? "#94b8e5" : "#fff4dc"} />
        <Suspense fallback={null}>
          <ReviewAvatar key={profile.id} profile={profile} action={action} sittingAdjustment={sittingAdjustment} />
          <Bench position={[0, BENCH_SPEC.groupY, 0]} />
        </Suspense>
        <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[30, 30]} /><meshStandardMaterial color="#7e9473" /></mesh>
        <gridHelper args={[10, 10]} position={[0, 0.002, 0]} />
        <OrbitControls target={[0, 1.3, 0]} />
      </Canvas>
    </div>
  </main>;
}
