"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { PLAYER_ANIM } from "@/constants/playerAnimations";
import { QUALITY_REVIEW_MODEL, REMI_REVIEW_MODEL, resolveModelClip, type PlayerModelProfile } from "@/domain/player/modelProfile";
import { PortraitPoseOverride, type FacialPose } from "@/lib/player/portraitExpressions";
import { PortraitExpressions } from "./PortraitExpressions";
import { CANON_REPA_MODEL, CANON_REMI_MODEL, PORTRAIT_REPA_MODEL, PORTRAIT_REMI_MODEL, CONTOUR_REPA_MODEL, CONTOUR_REMI_MODEL, ROUND_REPA_MODEL, ROUND_REMI_MODEL, STUDIO_REPA_MODEL, STUDIO_REMI_MODEL, TURNTABLE_REPA_MODEL, TURNTABLE_REMI_MODEL, GESTURE_REPA_MODEL, GESTURE_REMI_MODEL, POLISH_REPA_MODEL, POLISH_REMI_MODEL, STRIDE_REPA_MODEL, STRIDE_REMI_MODEL, SHOULDER_REPA_MODEL, SHOULDER_REMI_MODEL, STRIDE_V92_REPA_MODEL, STRIDE_V92_REMI_MODEL } from "@/lib/player/canonModelProfiles";
import { LOOPS_REPA_MODEL, LOOPS_REMI_MODEL } from "@/lib/player/jointLoopReviewProfiles";
import { ReviewCandidateBody } from "./ReviewCandidateBody";
import { Bench } from "./environment/Structures";
import { BENCH_SPEC } from "@/constants/world/objects";

const actions = {
  idle: { label: "대기", action: PLAYER_ANIM.IDLE },
  walk: { label: "걷기", action: PLAYER_ANIM.WALK },
  run: { label: "달리기", action: PLAYER_ANIM.RUN },
  sitdown: { label: "앉는 과정", action: PLAYER_ANIM.SIT },
  sit: { label: "앉아 있기", action: PLAYER_ANIM.SIT },
  standup: { label: "일어서는 과정", action: PLAYER_ANIM.IDLE },
  jump: { label: "점프", action: PLAYER_ANIM.IDLE },
  wave: { label: "인사", action: PLAYER_ANIM.WAVE },
  dance: { label: "춤", action: PLAYER_ANIM.DANCE },
} as const;
type Action = keyof typeof actions;
const views = {
  front: { label: "정면", yaw: 0, pitch: .02 },
  quarter: { label: "3/4", yaw: Math.PI / 5, pitch: .02 },
  oppositeQuarter: { label: "반대 3/4", yaw: -Math.PI / 5, pitch: .02 },
  side: { label: "측면", yaw: Math.PI / 2, pitch: .02 },
  back: { label: "후면", yaw: Math.PI, pitch: .02 },
  rearQuarter: { label: "뒤 3/4", yaw: Math.PI * .77, pitch: .14 },
  crown: { label: "위에서", yaw: .18, pitch: 1.20 },
  soles: { label: "발바닥", yaw: 0, pitch: -1.28 },
};
type View = keyof typeof views;
interface Seek { revision: number; phase: number }
// Compare the complete model captured before this revision in identical lighting.
const PREVIOUS_REVIEW_MODEL: PlayerModelProfile = {
  ...QUALITY_REVIEW_MODEL, urls: ["/api/local-player-review?asset=silhouette-repa-before"],
};
const PREVIOUS_REMI_MODEL: PlayerModelProfile = {
  ...REMI_REVIEW_MODEL, urls: ["/api/local-player-review?asset=silhouette-remi-before"],
};
const REPA_SILHOUETTE_MODEL: PlayerModelProfile = {
  ...QUALITY_REVIEW_MODEL, urls: ["/api/local-player-review?asset=silhouette-repa"],
};
const REMI_SILHOUETTE_MODEL: PlayerModelProfile = {
  ...REMI_REVIEW_MODEL, urls: ["/api/local-player-review?asset=silhouette-remi"],
};
const REMI_MANUAL_ARM_MODEL: PlayerModelProfile = {
  ...REMI_REVIEW_MODEL, urls: ["/api/local-player-review?asset=manual-arm"],
};
const PREVIOUS_REMI_MANUAL_ARM_MODEL: PlayerModelProfile = {
  ...REMI_REVIEW_MODEL, urls: ["/api/local-player-review?asset=manual-arm-before"],
};
const RESTART_REMI_MODEL: PlayerModelProfile = {
  ...REMI_REVIEW_MODEL, urls: ["/api/local-player-review?asset=restart-remi"],
};
const RESTART_REMI_BASE: PlayerModelProfile = {
  ...REMI_REVIEW_MODEL, urls: ["/api/local-player-review?asset=restart-remi-before"],
};
function CameraView({ view, compare, close }: { view: View; compare: boolean; close: boolean }) {
  const getThree = useThree((state) => state.get);
  const size = useThree((state) => state.size);
  const activeCamera = useThree((state) => state.camera);
  const activeControls = useThree((state) => state.controls);
  useEffect(() => {
    const { camera, controls } = getThree();
    const { yaw, pitch } = views[view];
    const targetY = close ? 1.96 : 1.35;
    const radius = 10 * Math.cos(pitch);
    camera.position.set(Math.sin(yaw) * radius, targetY + 10 * Math.sin(pitch), Math.cos(yaw) * radius);
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = Math.min(size.height / (close ? 1.83 : 3.65), size.width / (close ? (compare ? 5.32 : 2.65) : (compare ? 8.2 : 4.5)));
      camera.updateProjectionMatrix();
    }
    if (controls instanceof OrbitControlsImpl) {
      controls.target.set(0, targetY, 0);
      controls.update();
    }
  }, [getThree, activeCamera, activeControls, view, compare, close, size.height, size.width]);
  return null;
}

// Stationary ground seen by a camera following a character moving along +Z.
const trackSpacing = .70;
const trackVertices = new Float32Array(
  Array.from({ length: 13 }, (_, i) => {
    const z = (i - 6) * trackSpacing;
    return [-1.02, .002, z, -.73, .002, z, .73, .002, z, 1.02, .002, z];
  }).flat(),
);

function Preview({ profile, action, playing, speed, seek, offset, onFrame, facePose, plainTail, showTrack }: {
  profile: PlayerModelProfile; action: Action; playing: boolean; speed: number;
  showTrack?: boolean; plainTail?: boolean; facePose?: FacialPose | null; seek: Seek; offset: [number, number, number]; onFrame?: (phase: number) => void;
}) {
  const { scene: source, animations } = useGLTF(profile.urls[0]);
  const scene = useMemo(() => clone(source), [source]);
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const expression = useMemo(() => new PortraitPoseOverride(scene), [scene]);
  const name = action === "jump" ? profile.airborneClip
    : action === "sitdown" ? profile.transitions?.sit
      : action === "standup" ? profile.transitions?.stand
        : resolveModelClip(profile, actions[action].action);
  const clip = animations.find(a => a.name === name);
  const time = useRef(0), reportTime = useRef(0);
  const root = useRef<THREE.Group>(null!);
  const track = useRef<THREE.LineSegments>(null);
  const progress = useRef(0);
  const moving = action === "walk" || action === "run";
  const seating = action === "sit" || action === "sitdown" || action === "standup";
  useEffect(() => {
    expression.restore();
    mixer.stopAllAction();
    time.current = 0;
    if (clip) mixer.clipAction(clip).reset().setLoop(THREE.LoopRepeat, Infinity).play();
    return () => { mixer.stopAllAction(); mixer.uncacheRoot(scene); };
  }, [mixer, scene, clip, expression]);
  useEffect(() => {
    expression.restore();
    time.current = seek.phase * (clip?.duration ?? 1);
    progress.current = time.current;
    mixer.setTime(time.current);
  }, [seek, clip, mixer, expression]);
  useEffect(() => () => {
    scene.traverse(o => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); });
  }, [scene]);
  useFrame((state, delta) => {
    if (playing && clip) {
      const advance = Math.min(delta, .1) * speed;
      progress.current += advance;
      time.current = (time.current + advance) % clip.duration;
    }
    if (track.current && moving) track.current.position.z = -(progress.current * (profile.speeds?.[action] ?? 0)) % trackSpacing;
    expression.restore();
    if (clip) mixer.setTime(Math.min(time.current, clip.duration - 1e-6));
    if (facePose) expression.apply(facePose);
    const phase = clip ? time.current / clip.duration : 0;
    root.current.position.y = (seating ? BENCH_SPEC.groupY : 0) + (action === "jump" && !!profile.airborneClip ? 1.6333 * 4 * phase * (1 - phase) : 0);
    if (onFrame && state.clock.elapsedTime > reportTime.current) {
      onFrame(phase); reportTime.current = state.clock.elapsedTime + .12;
    }
  });
  return <group position={offset}>
    <group ref={root}>
      <group position={profile.centered ? [0, 0, 0] : [.15 * profile.scale, 0, -.035 * profile.scale]}>
        <ReviewCandidateBody scene={scene} profile={profile} action={PLAYER_ANIM.IDLE} sittingAdjustment={0} plainTail={plainTail} />
      </group>
    </group>
    {showTrack && moving && <lineSegments ref={track}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[trackVertices, 3]} /></bufferGeometry>
      <lineBasicMaterial color="#817966" />
    </lineSegments>}
    {seating && <Bench position={[0, BENCH_SPEC.groupY, 0]} />}
  </group>;
}

const pairs = {
  canon: [CANON_REPA_MODEL, CANON_REMI_MODEL],
  portrait: [PORTRAIT_REPA_MODEL, PORTRAIT_REMI_MODEL],
  contour: [CONTOUR_REPA_MODEL, CONTOUR_REMI_MODEL],
  round: [ROUND_REPA_MODEL, ROUND_REMI_MODEL],
  studio: [STUDIO_REPA_MODEL, STUDIO_REMI_MODEL],
  gesture: [GESTURE_REPA_MODEL, GESTURE_REMI_MODEL],
  gait: [STRIDE_REPA_MODEL, STRIDE_REMI_MODEL],
  shoulders: [SHOULDER_REPA_MODEL, SHOULDER_REMI_MODEL],
  finish: [STRIDE_V92_REPA_MODEL, STRIDE_V92_REMI_MODEL],
  polish: [POLISH_REPA_MODEL, POLISH_REMI_MODEL],
  turntable: [TURNTABLE_REPA_MODEL, TURNTABLE_REMI_MODEL],
} as const;
const parent = { portrait: "canon", contour: "portrait", round: "contour", studio: "round", turntable: "studio", gesture: "turntable", polish: "gesture", gait: "polish", shoulders: "gait", finish: "shoulders" } as const;

interface ReviewProps {
  character?: "repa" | "remi" | "pair" | "remi-arm" | "remi-restart";
  edition?: keyof typeof pairs | "joint-loops";
  initialView?: View;
  initialAction?: "idle" | "walk" | "run";
  waveStill?: boolean;
}

export function PlayerQualityReview(props: ReviewProps) {
  const { character, edition, initialView, initialAction, waveStill } = props;
  const selection = [character, edition, initialView, initialAction, waveStill].join("/");
  return <ReviewScene key={selection} {...props} />;
}

function ReviewScene({ character = "repa", edition, initialView = "front", waveStill = false, initialAction = "idle" }: ReviewProps) {
  const finish = edition === "finish";
  const shoulders = edition === "shoulders";
  const stride = edition === "gait" || shoulders || finish;
  const polish = edition === "polish";
  const gesture = edition === "gesture";
  const turntable = edition === "turntable";
  const studio = edition === "studio";
  const round = edition === "round";
  const contour = edition === "contour" || round || studio || turntable || gesture || polish || stride;
  const portrait = edition === "portrait" || contour;
  const portraitUrl = shoulders ? "/review/gait?detail=shoulders" : `/review/${edition}`;
  const characterUrl = portraitUrl + (shoulders ? "&character=" : "?character=");
  const selected = edition && edition !== "joint-loops" && edition !== "canon" ? edition : "portrait";
  const [portraitRepa, portraitRemi] = pairs[selected];
  const [priorRepa, priorRemi] = pairs[parent[selected]];
  const jointLoops = edition === "joint-loops";
  const canon = edition === "canon";
  const restart = character === "remi-restart";
  const paired = character === "pair";
  const manualArm = character === "remi-arm";
  const remi = character !== "repa";
  const name = paired ? "레파 · 레미" : remi ? "레미" : "레파";
  const profile = portrait ? (remi ? portraitRemi : portraitRepa) : canon ? (remi ? CANON_REMI_MODEL : CANON_REPA_MODEL) : jointLoops ? (remi ? LOOPS_REMI_MODEL : LOOPS_REPA_MODEL) : restart ? RESTART_REMI_MODEL : manualArm ? REMI_MANUAL_ARM_MODEL : remi ? REMI_SILHOUETTE_MODEL : REPA_SILHOUETTE_MODEL;
  const previous = portrait ? (paired ? portraitRepa : remi ? priorRemi : priorRepa) : canon ? (paired ? CANON_REPA_MODEL : remi ? LOOPS_REMI_MODEL : LOOPS_REPA_MODEL) : jointLoops ? (paired ? LOOPS_REPA_MODEL : remi ? RESTART_REMI_MODEL : REPA_SILHOUETTE_MODEL) : restart ? RESTART_REMI_BASE : manualArm ? PREVIOUS_REMI_MANUAL_ARM_MODEL : paired ? REPA_SILHOUETTE_MODEL : remi ? PREVIOUS_REMI_MODEL : PREVIOUS_REVIEW_MODEL;
  const [action, setAction] = useState<Action>(waveStill ? "wave" : initialAction);
  const [view, setView] = useState<View>(initialView);
  const [compare, setCompare] = useState(contour || (portrait ? paired : !canon || paired));
  const [close, setClose] = useState(portrait && !studio && !turntable && !gesture && !polish && !stride);
  const [facePose, setFacePose] = useState<FacialPose | null>(null);
  const [plainTail, setPlainTail] = useState(false);
  const [playing, setPlaying] = useState(!waveStill);
  const [night, setNight] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [phase, setPhase] = useState(waveStill ? 77 / 184 : 0);
  const [seek, setSeek] = useState<Seek>({ revision: 0, phase: waveStill ? 77 / 184 : 0 });
  const yaw = views[view].yaw;
  const offset = (sign: number): [number, number, number] => compare ? [sign * (close ? 1.34 : 1.8) * Math.cos(yaw), 0, -sign * (close ? 1.34 : 1.8) * Math.sin(yaw)] : [0, 0, 0];
  const changeAction = (value: Action) => {
    setAction(value); setPhase(0); setSeek(s => ({ revision: s.revision + 1, phase: 0 }));
  };
  return <main className="h-screen flex flex-col bg-[#eeece6] text-stone-800">
    <header className="px-5 py-4 border-b border-stone-300/60 flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-lg font-bold">{name} · {finish ? "외형 마감 v9.2" : shoulders ? "대기 자세 · 어깨 v9.1" : stride ? "대기·걷기·달리기 v9" : polish ? "외형 미세 마감 v8" : gesture ? "팔과 꼬리 v7" : turntable ? "전 방향 조형 v6" : studio ? "얼굴·발·꼬리 수정본" : round ? "정본 볼 윤곽" : contour ? "볼·턱선과 머리털" : portrait ? "얼굴과 표정" : canon ? "정본에서 새로 만든 모델" : jointLoops ? "어깨·팔꿈치 새 면 구성" : restart ? "원본부터 다시 만든 레미" : manualArm ? "한쪽 팔 시험" : "정본 재현 검토"}</h1><p className="text-xs text-stone-600 mt-1">{finish ? "앞 겨드랑이 곡면, 측면·후면 손바닥 패드 노출, 보행 꼬리 높이와 인사 표정을 v9.1과 비교해 봐." : shoulders ? "볼 아래에서 위팔로 이어지는 곡선을 정면과 사선에서 비교해 봐." : stride ? "정면과 측면에서 대기 자세를 돌려 보고, 걷기·달리기는 바닥 눈금과 발을 함께 봐." : polish ? "후면에서 뒤통수 보조개와 측면 줄결을, 정면과 달리기에서 어깨·팔꿈치 곡선을 v7과 비교해 봐." : gesture ? "대기와 인사에서 팔 선을 비교하고, 꼬리 단색을 켜서 굴곡을 확인해 봐." : turntable ? "뒤 3/4에서 꼬리 뿌리와 볼털을, 위와 아래에서 귀와 발 모양을 확인해 봐." : studio ? "정본을 펼쳐 볼과 꼬리의 배색을 비교하거나, 걷기와 달리기를 골라 옆모습을 확인해 봐." : contour ? "정면과 사선에서 아래 볼의 곡선과 정수리 털끝을 비교해 봐." : portrait ? "시점을 돌리거나 표정 조절을 펼쳐 눈꺼풀과 입 모양을 확인해 봐." : canon ? "정본 이미지를 펼쳐 얼굴과 비율을 비교하거나, 옆으로 돌려 움직임을 확인해 봐." : jointLoops ? "정면에서 손 방향을, 측면에서 팔 두께와 보폭을 비교해 봐." : restart ? "같은 원본에서 만든 두 모델이야. 걷기·달리기·인사에서 어깨와 옆구리를 비교해 봐." : manualArm ? "미채택 시험본 · 팔을 크게 굽히거나 올리면 변형이 남아 있어" : "현행 MASTER의 얼굴·몸 비율·배색 기준"}</p></div>
      <nav className="flex gap-4 text-sm">
        {portrait ? <>
          {finish && <Link className="underline" href={`/review/gait?detail=shoulders&character=${character}`}>이전 v9.1</Link>}
          {shoulders && <Link className="underline" href={`/review/finish?character=${character}`}>외형 마감 v9.2</Link>}
          {stride && !finish && <Link className="underline" href={shoulders ? `/review/gait?character=${character}` : `/review/gait?detail=shoulders&character=${character}`}>{shoulders ? "보행 v9 비교" : "어깨 수정 v9.1"}</Link>}
          {(polish || gesture) && <Link className="underline" href={`/review/gait?character=${character}`}>대기·보행 v9</Link>}
          {polish && <Link className="underline" href={`/review/gesture?character=${character}`}>이전 v7</Link>}
          {gesture && <Link className="underline" href={`/review/polish?character=${character}`}>외형 마감 v8</Link>}
          {gesture && <Link className="underline" href="/review/gesture?character=remi&pose=wave">레미 인사 전후</Link>}
          {turntable && <Link className="underline" href="/review/gesture">팔과 꼬리 수정본</Link>}
          {studio && <Link className="underline" href={`/review/turntable?character=${character}`}>전 방향 수정본</Link>}
          {round && <Link className="underline" href={`/review/studio?character=${character}`}>얼굴·발·꼬리 수정본</Link>}
          {!contour && <Link className="underline" href="/review/contour">얼굴선 수정본</Link>}
          <Link className="underline" href={characterUrl+"repa"}>레파</Link>
          <Link className="underline" href={characterUrl+"remi"}>레미</Link>
          <Link className="underline" href={portraitUrl}>함께 보기</Link>
          <Link className="underline" href={`/review/village?${edition}=${remi && !paired ? "remi" : "repa"}`}>마을에서 움직이기</Link>
        </> : canon ? <>
          <Link className="underline" href="/review/portrait">디테일 수정본</Link>
          <Link className="underline" href="/review/canon?character=repa">레파 비교</Link>
          <Link className="underline" href="/review/canon?character=remi">레미 비교</Link>
          <Link className="underline" href="/review/canon">둘이 함께</Link>
          <Link className="underline" href={`/review/village?canon=${remi && !paired ? "remi" : "repa"}`}>마을에서 움직이기</Link>
        </> : jointLoops ? <><Link className="underline" href="/review/characters?joints=repa">레파 전후</Link><Link className="underline" href="/review/characters?joints=remi">레미 전후</Link><Link className="underline" href="/review/characters?joints=pair">둘이 함께</Link><Link className="underline" href={`/review/village?joints=${remi && !paired ? "remi" : "repa"}`}>마을에서 움직이기</Link></> : (manualArm || restart) ? <Link className="underline" href="/review/remi">기존 레미 검토</Link> : <>
          {paired ? <><Link className="underline" href="/review/quality">레파 전후 비교</Link><Link className="underline" href="/review/remi">레미 전후 비교</Link></> : <Link className="underline" href="/review/characters">둘이 함께 보기</Link>}
          <Link className="underline" href={remi ? "/review/remi/village" : "/review/village"}>마을에서 움직여 보기 ↗</Link>
        </>}
      </nav>
    </header>
    <details className="px-5 py-2 border-b border-stone-300/60 text-sm">
      <summary className="cursor-pointer">제작 기준 · {name} MASTER 보기</summary>
      <div className="flex flex-wrap gap-3">
        {(paired ? ["repa", "remi"] : [remi ? "remi" : "repa"]).map(id => <Image key={id} src={`/api/local-player-review?asset=${id}-master`} alt={`현행 ${id === "repa" ? "레파" : "레미"} MASTER: 얼굴·몸·색의 최우선 기준`} width={1536} height={1024} unoptimized className="max-h-[32vh] w-auto my-3 rounded" />)}
      </div>
    </details>
    {portrait && <PortraitExpressions value={facePose} onChange={setFacePose} />}
    <section className="px-5 py-3 flex flex-wrap gap-4 items-center text-sm" aria-label="비교 설정">
      <label>동작 <select aria-label="검토 동작" value={action} onChange={e => changeAction(e.target.value as Action)} className="bg-white rounded px-2 py-1.5">
        {Object.entries(actions).map(([value, a]) => <option key={value} value={value}>{a.label}</option>)}
      </select></label>
      <label>시점 <select aria-label="검토 시점" value={view} onChange={e => setView(e.target.value as View)} className="bg-white rounded px-2 py-1.5">
        {Object.entries(views).map(([value, v]) => <option key={value} value={value}>{v.label}</option>)}
      </select></label>
      {(gesture || polish || stride) && <label className="flex items-center gap-2"><input type="checkbox" checked={plainTail} onChange={e => setPlainTail(e.target.checked)} />꼬리 단색</label>}
      {portrait && <label className="flex items-center gap-2"><input type="checkbox" checked={close} onChange={e=>setClose(e.target.checked)}/>얼굴 확대</label>}
      {!paired && <label className="flex items-center gap-2"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} />{finish ? "v9.1과 나란히 보기" : shoulders ? "v9와 나란히 보기" : stride ? "v8과 나란히 보기" : polish ? "v7과 나란히 보기" : gesture ? "v6와 나란히 보기" : turntable ? "v5와 나란히 보기" : studio ? "v4와 나란히 보기" : contour ? "이전 얼굴과 나란히 보기" : portrait ? "1차 모델과 나란히 보기" : canon ? "이전 모델과 나란히 보기" : "수정 전 모델과 비교"}</label>}
      <label className="flex items-center gap-2"><input type="checkbox" checked={night} onChange={e => setNight(e.target.checked)} />밤 조명</label>
      <button onClick={() => setPlaying(p => !p)} className="rounded bg-stone-800 text-white px-3 py-1.5">{playing ? "일시정지" : "재생"}</button>
      <label>속도 <select aria-label="재생 속도" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
        <option value={.25}>0.25×</option><option value={.5}>0.5×</option><option value={1}>1×</option>
      </select></label>
      <label className="flex items-center gap-2">구간 <input aria-label="동작 구간" type="range" min={0} max={1} step={.005} value={phase} onChange={e => {
        const next = Number(e.target.value); setPlaying(false); setPhase(next); setSeek(s => ({ revision: s.revision + 1, phase: next }));
      }} /><span className="tabular-nums w-10">{Math.round(phase * 100)}%</span></label>
    </section>
    <div className="flex-1 min-h-0 relative">
      <div className="absolute z-10 inset-x-0 top-3 flex justify-around pointer-events-none text-sm text-stone-500">
        {compare && <span>{paired ? "레파" : finish ? "이전 v9.1" : shoulders ? "이전 v9" : stride ? "이전 v8" : polish ? "이전 v7" : gesture ? "이전 v6" : turntable ? "이전 v5" : studio ? "이전 v4" : contour ? "이전 얼굴" : portrait ? "1차 모델" : canon ? "이전 관절 수정본" : restart ? "처음 방식 기준본" : "수정 전"} · {actions[action].label}</span>}
        <span>{paired ? "레미" : finish ? "외형 마감 v9.2" : shoulders ? "어깨 수정 v9.1" : stride ? "수정 v9" : polish ? "수정 v8" : gesture ? "수정 v7" : turntable ? "수정 v6" : studio ? "수정 v5" : contour ? "수정한 얼굴" : portrait ? "정밀 마감" : canon ? "새 모델" : manualArm ? "시험본" : "수정 후"} · {actions[action].label}</span>
      </div>
      <Canvas shadows={{ type: THREE.PCFShadowMap }} orthographic camera={{ position: [0, 1.55, 10], zoom: 88, near: .1, far: 60 }} dpr={[1, 1.5]}>
        <color attach="background" args={[night ? "#172438" : "#eeece6"]} />
        <ambientLight intensity={night ? .4 : 1.3} />
        <directionalLight position={[4, 7, 6]} intensity={night ? 1.1 : 2.4} color={night ? "#b8d3ff" : "#fff2db"} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-7} shadow-camera-right={7} shadow-camera-top={7} shadow-camera-bottom={-5} shadow-normalBias={.03} />
        <directionalLight position={[-4, 3, -4]} intensity={night ? .4 : 1} color="#e5edff" />
        <Suspense fallback={null}>
          {compare && <Preview showTrack={stride} plainTail={plainTail} profile={previous} action={action} playing={playing} speed={speed} seek={seek} offset={offset(-1)} facePose={paired || contour ? facePose : null} />}
          <Preview showTrack={stride} plainTail={plainTail} profile={profile} action={action} playing={playing} speed={speed} seek={seek} offset={offset(1)} facePose={facePose} onFrame={setPhase} />
        </Suspense>
        {view !== "soles" && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.012, 0]} receiveShadow><planeGeometry args={[100, 100]} /><meshStandardMaterial color={night ? "#25354a" : "#dad7cf"} roughness={1} /></mesh>}
        <OrbitControls makeDefault target={[0, 1.35, 0]} minZoom={40} maxZoom={portrait ? 500 : 220} />
        <CameraView view={view} compare={compare} close={close} />
      </Canvas>
    </div>
    <footer className="px-5 py-3 text-xs text-stone-600 border-t border-stone-300/60">같은 조명에서 비교 · 마우스로 회전/확대 · 점프 높이는 실제 이동 물리 기준 · 외형 최종 선택 전인 개발 검토본</footer>
  </main>;
}
