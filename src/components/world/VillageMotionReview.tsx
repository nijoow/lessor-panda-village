"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { PLAYER_CONTROL_BY_CODE } from "@/constants/playerControls";
import { DayNightCycle, StylizedEnvironment } from "@/components/Scene";
import { useFollowPlayer } from "@/hooks/useFollowPlayer";
import { World } from "./World";
import { usePandaModel, PandaBody } from "./PandaModel";
import { NativeSequenceReview } from "./NativeSequenceReview";
import { ReviewCandidateBody } from "./ReviewCandidateBody";
import { CANON_REPA_MODEL, CANON_REMI_MODEL, PORTRAIT_REPA_MODEL, PORTRAIT_REMI_MODEL, CONTOUR_REPA_MODEL, CONTOUR_REMI_MODEL, ROUND_REPA_MODEL, ROUND_REMI_MODEL, STUDIO_REPA_MODEL, STUDIO_REMI_MODEL, TURNTABLE_REPA_MODEL, TURNTABLE_REMI_MODEL, GESTURE_REPA_MODEL, GESTURE_REMI_MODEL, POLISH_REPA_MODEL, POLISH_REMI_MODEL, STRIDE_REPA_MODEL, STRIDE_REMI_MODEL, SHOULDER_REPA_MODEL, SHOULDER_REMI_MODEL, STRIDE_V92_REPA_MODEL, STRIDE_V92_REMI_MODEL } from "@/lib/player/canonModelProfiles";
import { LOOPS_REPA_MODEL, LOOPS_REMI_MODEL } from "@/lib/player/jointLoopReviewProfiles";
import { REMI_REVIEW_MODEL, QUALITY_REVIEW_MODEL, ORIGINAL_POLISH_REVIEW_MODEL, ART_REVIEW_MODEL, CURRENT_PLAYER_MODEL, MOTION_REVIEW_MODEL, NEUTRAL_REVIEW_MODEL, resolveModelClip, type PlayerModelProfile } from "@/domain/player/modelProfile";
import { PlayerController, EMPTY_PLAYER_KEYS, type PlayerKeys } from "@/domain/player/controller";
import { PLAYER_MOTION, type PlayerPose, type MoveRequest } from "@/domain/player";
import { PLAYER_ANIM, type EmoteAnim } from "@/constants/playerAnimations";
import { BENCHES, BAMBOO, NOTICE_BOARDS } from "@/constants/world";
import { checkCollision } from "@/utils/collision";
import { findPath } from "@/utils/pathfinder";
import { useMoveTargetStore } from "@/stores/moveTargetStore";
import { worldFrameState } from "@/runtime/worldFrameState";


type ReviewView = "village-front" | "village-back" | "front" | "quarter" | "side" | "back";
const reviewViews: Record<ReviewView, [number, number, number]> = {
  "village-front": [0, 9, 27], "village-back": [0, 9, -27],
  front: [0, 1.2, 8], quarter: [6, 2, 6], side: [8, 1.2, 0], back: [0, 1.2, -8],
};
function ReviewCamera({ view, native }: { view: ReviewView; native: boolean }) {
  const applied = useRef<string | null>(null);
  useFrame(({ camera, controls }) => {
    if (applied.current === `${native}:${view}` || !(controls instanceof OrbitControlsImpl) || !(camera instanceof THREE.PerspectiveCamera)) return;
    const orbit = controls;
    if (native) {
      const bench = BENCHES[0];
      orbit.target.set(bench.x - 1.6, 1.3, bench.z);
      const offset: [number, number, number] = view === "quarter" ? [-6, 2, 6] : view === "village-front" ? [-18, 9, 20] : reviewViews[view];
      camera.position.copy(orbit.target).add(new THREE.Vector3(...offset).applyAxisAngle(new THREE.Vector3(0, 1, 0), bench.rotation));
    } else camera.position.copy(orbit.target).add(new THREE.Vector3(...reviewViews[view]));
    camera.fov = view.startsWith("village-") ? 35 : 42; camera.updateProjectionMatrix();
    orbit.update(); applied.current = `${native}:${view}`;
  });
  return null;
}

interface Commands { move: MoveRequest | null; sit: number; autoSit: boolean; jump: number; emote: { requestId: number; anim: EmoteAnim } | null }
interface Snapshot { pose: PlayerPose; model: keyof typeof profiles; at: number }
const profiles = {
  "finish-repa": STRIDE_V92_REPA_MODEL, "finish-remi": STRIDE_V92_REMI_MODEL,
  "shoulders-repa": SHOULDER_REPA_MODEL, "shoulders-remi": SHOULDER_REMI_MODEL,
  "gait-repa": STRIDE_REPA_MODEL, "gait-remi": STRIDE_REMI_MODEL, "polish-repa": POLISH_REPA_MODEL, "polish-remi": POLISH_REMI_MODEL, "gesture-repa": GESTURE_REPA_MODEL, "gesture-remi": GESTURE_REMI_MODEL, "turntable-repa": TURNTABLE_REPA_MODEL, "turntable-remi": TURNTABLE_REMI_MODEL, "studio-repa": STUDIO_REPA_MODEL, "studio-remi": STUDIO_REMI_MODEL, "round-repa": ROUND_REPA_MODEL, "round-remi": ROUND_REMI_MODEL, "contour-repa": CONTOUR_REPA_MODEL, "contour-remi": CONTOUR_REMI_MODEL, "portrait-repa": PORTRAIT_REPA_MODEL, "portrait-remi": PORTRAIT_REMI_MODEL, "canon-repa": CANON_REPA_MODEL, "canon-remi": CANON_REMI_MODEL, "loops-repa": LOOPS_REPA_MODEL, "loops-remi": LOOPS_REMI_MODEL, "remi-review": REMI_REVIEW_MODEL, "repa-quality": QUALITY_REVIEW_MODEL, "neutral-v2-tail-color": ORIGINAL_POLISH_REVIEW_MODEL, "neutral-v3-art": ART_REVIEW_MODEL, current: CURRENT_PLAYER_MODEL, "neutral-v2": NEUTRAL_REVIEW_MODEL, "neutral-v2-motion": MOTION_REVIEW_MODEL };
const collision = (x: number, z: number, y = 0) => checkCollision(x, z, y, () => false);
const makeController = () => new PlayerController({ benches: BENCHES, bamboo: BAMBOO, boards: NOTICE_BOARDS, isHarvested: () => false, collision, findPath: (a, b) => findPath(a, b, collision) });
const noop = () => {};
const noPeer = () => undefined;

function ReviewBody({ model, action, nightFill = false }: { nightFill?: boolean; model: ReturnType<typeof usePandaModel>; action: PlayerPose["anim"] }) {
  if (model.profile.renderer === "legacy") return <PandaBody nodes={model.nodes} materials={model.materials} castShadow />;
  // Source body center is x=-0.15, z=+0.035. Center it on the controller capsule.
  return <group position={model.profile.centered ? [0, 0, 0] : [.15 * model.profile.scale, 0, -.035 * model.profile.scale]}>
    <ReviewCandidateBody scene={model.scene} profile={model.profile} action={action} sittingAdjustment={0} nightFill={nightFill} />
  </group>;
}
function ReviewPeer({ snapshot, nightFill }: { snapshot: Snapshot; nightFill: boolean }) {
  const group = useRef<THREE.Group>(null!);
  const model = usePandaModel(group, true, profiles[snapshot.model]);
  useFrame(() => {
    group.current.position.set(snapshot.pose.x, snapshot.pose.y, snapshot.pose.z);
    group.current.rotation.y = snapshot.pose.ry;
    model.playAction(snapshot.pose.anim, .2, 1, snapshot.pose.y > .06);
  });
  return <group ref={group}><ReviewBody model={model} action={snapshot.pose.anim} nightFill={nightFill} /></group>;
}
function Prop({ asset, position, rotation = 0 }: { asset: string; position: [number, number, number]; rotation?: number }) {
  const { scene } = useGLTF(`/api/local-player-review?asset=${asset}`);
  const clone = useMemo(() => scene.clone(true), [scene]);
  useEffect(() => { clone.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } }); }, [clone]);
  return <primitive object={clone} position={position} rotation={[0, rotation, 0]} dispose={null} />;
}
function AnimatedReviewBody({ profile, pose, nightFill }: { nightFill: boolean; profile: PlayerModelProfile; pose: React.RefObject<PlayerPose> }) {
  const group = useRef<THREE.Group>(null!);
  const model = usePandaModel(group, false, profile);
  useFrame(() => model.playAction(pose.current.anim, pose.current.anim === PLAYER_ANIM.SIT ? .35 : .25, 1, pose.current.y > .06));
  return <group ref={group}><ReviewBody model={model} action={PLAYER_ANIM.IDLE} nightFill={nightFill} /></group>;
}
function ReviewActor({ profile, commands, onAutoSit, onSample, publish, nightFill }: {
  nightFill: boolean; profile: PlayerModelProfile; commands: React.RefObject<Commands>; onAutoSit: () => void; onSample: (text: string) => void; publish: (pose: PlayerPose) => void;
}) {
  const group = useRef<THREE.Group>(null!);
  const lastMove = useRef<MoveRequest | null>(null);
  const lastJump = useRef(0);
  const visualPose = useRef<PlayerPose>({ x: 0, y: 0, z: 0, ry: 0, anim: PLAYER_ANIM.IDLE });
  const controller = useRef<ReturnType<typeof makeController> | null>(null);
  if (controller.current === null) controller.current = makeController();
  const keys = useRef<PlayerKeys>({ ...EMPTY_PLAYER_KEYS });
  const activeMove = useRef<MoveRequest | null>(null);
  const lastButtonMove = useRef<MoveRequest | null>(null);
  useFollowPlayer(group, 1.3);
  const frames = useRef<number[]>([]);
  const nextSample = useRef(0), nextPublish = useRef(0);
  useEffect(() => {
    const set = (e: KeyboardEvent, down: boolean) => {
      if (down && e.target instanceof HTMLElement && e.target.closest("input,select,button,textarea")) return;
      const control = PLAYER_CONTROL_BY_CODE.get(e.code);
      if (control) { e.preventDefault(); keys.current[control] = down; }
    };
    const down = (e: KeyboardEvent) => set(e, true), up = (e: KeyboardEvent) => set(e, false);
    const blur = () => { keys.current = { ...EMPTY_PLAYER_KEYS }; };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); worldFrameState.resetPlayer(); };
  }, []);
  useFrame((state, delta) => {
    const c = commands.current;
    if (c.move !== lastButtonMove.current) { lastButtonMove.current = c.move; activeMove.current = c.move; }
    const clicked = useMoveTargetStore.getState().request;
    if (clicked && clicked !== lastMove.current) { lastMove.current = clicked; activeMove.current = { ...clicked, requestId: performance.now() }; }
    const speedMultiplier = profile.speeds ? (keys.current.run ? profile.speeds.run / PLAYER_MOTION.runSpeed : profile.speeds.walk / PLAYER_MOTION.walkSpeed) : 1;
    const jump = c.jump !== lastJump.current; lastJump.current = c.jump;
    const frame = controller.current!.step({ delta, speedMultiplier, footstepDistance: profile.stepLengths?.[keys.current.run ? "run" : "walk"], camera: state.camera.position, keys: { ...keys.current, jump: keys.current.jump || jump }, disabled: false, commands: { move: activeMove.current, sit: c.sit, harvest: 0, emote: c.emote } });
    const p = frame.pose;
    if (c.autoSit && frame.nearby.bench === 0 && p.anim === PLAYER_ANIM.IDLE) { onAutoSit(); }
    group.current.position.set(p.x, p.y, p.z); group.current.rotation.y = p.ry;
    visualPose.current = { ...p };
    // Native clip bones, including the calibrated root, crossfade in the mixer.


    worldFrameState.publishPlayer(p, p.ry, p.anim, p.anim !== PLAYER_ANIM.IDLE, state.clock.elapsedTime);
    if (state.clock.elapsedTime > nextPublish.current) { publish({ ...p }); nextPublish.current = state.clock.elapsedTime + 1 / 15; }
    if (delta < .5) frames.current.push(delta * 1000);
    if (frames.current.length > 600) frames.current.shift();
    if (state.clock.elapsedTime > nextSample.current) {
      const sorted = [...frames.current].sort((a, b) => a - b);
      const p50 = sorted[Math.floor(sorted.length * .5)] ?? 0, p95 = sorted[Math.floor(sorted.length * .95)] ?? 0;
      onSample(`x ${p.x.toFixed(2)} · z ${p.z.toFixed(2)} · ${p.y > .06 ? "점프" : p.anim === PLAYER_ANIM.SIT ? "앉기" : p.anim === PLAYER_ANIM.WALK ? "걷기" : p.anim === PLAYER_ANIM.RUN ? "달리기" : p.anim === PLAYER_ANIM.WAVE ? "인사" : p.anim === PLAYER_ANIM.DANCE ? "춤" : "대기"} · 클립 ${resolveModelClip(profile, p.anim) ? "매핑 있음" : "미지원"} | ${sorted.length}프레임 p50 ${p50.toFixed(1)}ms / p95 ${p95.toFixed(1)}ms · ${state.gl.info.render.calls} calls / ${state.gl.info.render.triangles.toLocaleString()} tris`);
      nextSample.current = state.clock.elapsedTime + .5;
    }
  });
  // Candidate grounding is already inside ReviewCandidateBody; avoid double offsets.
  return <group ref={group} dispose={null}><AnimatedReviewBody key={profile.id} profile={profile} pose={visualPose} nightFill={nightFill} /></group>;
}

/** Dev-only harness: real village/rendering/controller, ephemeral same-origin peer transport.
 * Never mounts auth, useMultiplayer, guestbook persistence, or world snapshot writes.
 */
export function VillageMotionReview({ initialModel = "repa-quality" }: { initialModel?: keyof typeof profiles }) {
  const [id, setId] = useState<keyof typeof profiles | "volume-v6" | "volume-v7" | "volume-v8">(initialModel);
  const [playing, setPlaying] = useState(true);
  const [sequence, setSequence] = useState({ revision: 0, time: 0 });
  const modelReview = id === "finish-repa" || id === "finish-remi"
    ? `/review/finish?character=${id.slice("finish-".length)}`
    : id === "shoulders-repa" || id === "shoulders-remi"
    ? `/review/gait?detail=shoulders&character=${id.slice("shoulders-".length)}`
    : id === "gait-repa" || id === "gait-remi"
    ? `/review/gait?character=${id.slice("gait-".length)}`
    : id === "polish-repa" || id === "polish-remi"
    ? `/review/polish?character=${id.slice("polish-".length)}`
    : id === "gesture-repa" || id === "gesture-remi"
    ? `/review/gesture?character=${id.slice("gesture-".length)}`
    : id === "turntable-repa" || id === "turntable-remi"
    ? `/review/turntable?character=${id.slice("turntable-".length)}`
    : id === "remi-review" ? "/review/remi" : "/review/quality";
  const native = id === "volume-v6" || id === "volume-v7" || id === "volume-v8";
  const latest = id === "volume-v7" || id === "volume-v8";
  const [view, setView] = useState<ReviewView>("quarter");
  const [night, setNight] = useState(false), [props, setProps] = useState(false);
  const [faceFill, setFaceFill] = useState(true);
  const [connected, setConnected] = useState(false), [peers, setPeers] = useState<Record<string, Snapshot>>({});
  const [sample, setSample] = useState("모델 로딩 중"), [reset, setReset] = useState(0);
  const commands = useRef<Commands>({ move: null, sit: 0, autoSit: false, jump: 0, emote: null });
  const channel = useRef<BroadcastChannel | null>(null), last = useRef<PlayerPose | null>(null);
  const peerId = useRef("");
  useEffect(() => {
    if (!connected || native) return;
    peerId.current = crypto.randomUUID();
    const bc = new BroadcastChannel("repa-local-village-review-v1"); channel.current = bc;
    const send = () => { if (last.current) bc.postMessage({ kind: "pose", id: peerId.current, pose: last.current, model: id }); };
    bc.onmessage = ({ data }) => {
      if (!data || typeof data.id !== "string" || data.id.length > 64 || data.id === peerId.current) return;
      if (data.kind === "hello") { send(); return; }
      if (data.kind === "bye") { setPeers(p => { const next = { ...p }; delete next[data.id]; return next; }); return; }
      const p = data.pose;
      if (data.kind !== "pose" || !Object.hasOwn(profiles, data.model) || !p || ![p.x, p.y, p.z, p.ry].every(v => Number.isFinite(v) && Math.abs(v) < 500) || !Object.values(PLAYER_ANIM).includes(p.anim)) return;
      setPeers(prev => ({ ...prev, [data.id]: { pose: p, model: data.model, at: Date.now() } }));
    };
    bc.postMessage({ kind: "hello", id: peerId.current });
    const expiry = window.setInterval(() => setPeers(prev => Object.fromEntries(Object.entries(prev).filter(([, p]) => Date.now() - p.at < 3000))), 1000);
    return () => { clearInterval(expiry); bc.postMessage({ kind: "bye", id: peerId.current }); bc.close(); channel.current = null; setPeers({}); };
  }, [connected, id, native]);
  const publish = (pose: PlayerPose) => { last.current = pose; channel.current?.postMessage({ kind: "pose", id: peerId.current, pose, model: id }); };
  const restart = () => { commands.current = { move: null, sit: 0, autoSit: false, jump: 0, emote: null }; setReset(x => x + 1); };
  return <main className="h-screen flex flex-col bg-stone-100 text-stone-900">
    <section className="p-3 space-y-2 text-sm" aria-label="개발 마을 검토">
      <h1 className="font-bold">레파빌리지 · 개발 시험 · 외형 미승인</h1>
      <div className="flex flex-wrap gap-3 items-center">
        <label>모델 <select aria-label="검토 모델" value={id} onChange={e => { setId(e.target.value as typeof id); setConnected(false); setSequence(s => ({ revision: s.revision + 1, time: 0 })); setPlaying(true); setSample("모델 로딩 중"); }}>
          <option value="finish-repa">레파 · 외형 마감 v9.2</option><option value="finish-remi">레미 · 외형 마감 v9.2</option>
          <option value="shoulders-repa">레파 · 대기 어깨 v9.1</option><option value="shoulders-remi">레미 · 대기 어깨 v9.1</option>
          <option value="gait-repa">레파 · 자세와 보행 v9</option><option value="gait-remi">레미 · 자세와 보행 v9</option><option value="polish-repa">레파 · 외형 마감 v8</option><option value="polish-remi">레미 · 외형 마감 v8</option><option value="gesture-repa">레파 · 팔과 꼬리 v7</option><option value="gesture-remi">레미 · 팔과 꼬리 v7</option><option value="turntable-repa">레파 · 전 방향 v6</option><option value="turntable-remi">레미 · 전 방향 v6</option><option value="studio-repa">레파 · 얼굴과 전신 v5</option><option value="studio-remi">레미 · 얼굴과 전신 v5</option><option value="round-repa">레파 · 정본 볼 윤곽</option><option value="round-remi">레미 · 정본 볼 윤곽</option><option value="contour-repa">레파 · 볼과 털끝 수정</option><option value="contour-remi">레미 · 볼과 털끝 수정</option><option value="portrait-repa">레파 · 정밀 마감</option><option value="portrait-remi">레미 · 정밀 마감</option><option value="canon-repa">레파 · 정본에서 새로 만든 모델</option><option value="canon-remi">레미 · 정본에서 새로 만든 모델</option><option value="loops-repa">레파 · 새 관절</option><option value="loops-remi">레미 · 새 관절과 꼬리</option><option value="remi-review">레미 · 조형/이동 검토</option><option value="repa-quality">레파 · 비율/색/동작 개선</option><option value="neutral-v2-tail-color">원래 레파 · 꼬리/색 국소 보정</option><option value="volume-v8">비채택 보관 · v8f</option><option value="volume-v7">비채택 보관 · v7j</option><option value="volume-v6">비채택 보관 · v6f</option><option value="neutral-v3-art">이전 v3 색 보정 · 보관</option><option value="current">기존 모델</option><option value="neutral-v2">후보 원본 · 대기만</option><option value="neutral-v2-motion">원래 레파 · 수정 전</option>
        </select></label>
        <label>시점 <select aria-label="검토 시점" value={view} onChange={e => setView(e.target.value as ReviewView)}>
          <option value="village-front">마을 원거리 · 정면 · FOV35</option><option value="village-back">마을 원거리 · 후면 · FOV35</option>
          <option value="front">형태 정면</option><option value="quarter">형태 3/4</option><option value="side">형태 측면</option><option value="back">형태 후면</option>
        </select></label>
        <button disabled={native} onClick={() => { commands.current.move = { x: 2.1, z: 5.55, requestId: performance.now() }; commands.current.autoSit = true; }}>벤치까지 걷고 앉기</button>
        <button disabled={native} onClick={() => { commands.current.autoSit = false; commands.current.sit++; }}>앉기/일어서기</button>
        <button disabled={native} onClick={() => { commands.current.autoSit = false; commands.current.move = { x: 0, z: 0, requestId: performance.now() }; }}>출발점으로 걷기</button>
        <button disabled={native} onClick={restart}>위치 초기화</button>
        <button disabled={native} onClick={() => { commands.current.jump++; }}>점프</button>
        <button disabled={native} onClick={() => { commands.current.emote = { requestId: performance.now(), anim: PLAYER_ANIM.WAVE }; }}>인사</button>
        <button disabled={native} onClick={() => { commands.current.emote = { requestId: performance.now(), anim: PLAYER_ANIM.DANCE }; }}>춤</button>
        <a href={modelReview}>원본 비교·동작 자세히 보기 ↗</a>
        <label><input type="checkbox" checked={night} onChange={e => setNight(e.target.checked)} /> 기존 밤 조명</label>
        <label><input type="checkbox" disabled={native} checked={faceFill} onChange={e => setFaceFill(e.target.checked)} /> 후보 야간 보정</label>
        <label><input type="checkbox" checked={props} onChange={e => setProps(e.target.checked)} /> 소품 파생 3종</label>
        <label><input type="checkbox" disabled={native} checked={connected} onChange={e => setConnected(e.target.checked)} /> 로컬 피어 연결</label>
        <span>피어 {Object.keys(peers).length}명</span>
      </div>
      {native && <div className="flex flex-wrap gap-3 items-center" aria-label="연속 동작 재생">
        <button onClick={() => { setSequence(s => ({ revision: s.revision + 1, time: 0 })); setPlaying(true); }}>처음부터 재생</button>
        <button onClick={() => setPlaying(p => !p)}>{playing ? "일시정지" : "이어 재생"}</button>
        <label>구간 <select aria-label="동작 구간" value={sequence.time} onChange={e => { setSequence(s => ({ revision: s.revision + 1, time: Number(e.target.value) })); setPlaying(false); }}>
          <option value={0}>대기 시작</option><option value={1.4}>걷기 중간</option><option value={3.4}>방향 전환</option><option value={4.8}>착석 준비</option>{latest && <option value={5.3}>도약 중간</option>}<option value={latest ? 6.5 : 6}>앉아 있기</option><option value={latest ? 7.95 : 7.3}>기립 중간</option><option value={latest ? 9.7 : 8.4}>기립 후</option>
        </select></label>
        <span>6개 네이티브 클립 · {latest ? "10.3" : "8.9"}초 연속 검토 · 속도 1.4 units/s · 외형/자연스러움 미승인</span>
      </div>}
      <p role="status">{sample}</p>
      <p>WASD/방향키 이동 · Shift 달리기 · Space 점프 · 1 인사 · 2 춤 · E 앉기 · 지면 클릭 이동 · 마우스 회전/확대. 기존 지형·길·벤치·방명록 외형 재사용. 원본/이전 파생/개선 후보 전환으로 복귀 가능. 같은 시점에서 비교해. 걷기 2.8·달리기 5.2 units/s에 발 접지를 맞췄어. 이전 후보는 비교용으로 남겨뒀고 최종 외형은 정본과 함께 검토해.</p>
      <p>로컬 피어는 이 브라우저의 같은 출처 탭 사이 시험이야. 운영 Supabase 접속·영속 쓰기 없음. 소품은 배치 비교용·충돌 미연결. 개선 후보는 달리기·점프·인사·춤도 시험할 수 있어. 원본 후보의 미지원 동작은 정지 자세로 표시해.</p>
    </section>
    <div className="flex-1 min-h-0" tabIndex={0} aria-label="마을 장면">
      <Canvas shadows camera={{ position: [-8, 3.6, -5.5], fov: 42 }} dpr={1} gl={{ antialias: true }}>
        <DayNightCycle isNight={night} /><StylizedEnvironment isNight={night} />
        <Suspense fallback={null}>
          <World onReady={noop} isNight={night} nickname={null} inputLocked={native} remotePlayerIds={[]} getPlayerData={noPeer} myId="local-review" broadcastMove={noop} />
          {native ? <NativeSequenceReview key={id} asset={id} playing={playing} command={sequence} onSample={setSample} /> : <ReviewActor key={reset} profile={profiles[id]} nightFill={night && faceFill} commands={commands} onAutoSit={() => { commands.current = { ...commands.current, sit: commands.current.sit + 1, autoSit: false }; }} onSample={setSample} publish={publish} />}
          {Object.entries(peers).map(([key, p]) => <ReviewPeer key={`${key}:${p.model}`} snapshot={p} nightFill={night && faceFill} />)}
          {props && <><Prop asset="mailbox" position={[1, 0, 2.7]} /><Prop asset="plant" position={[2, 0, 7.8]} /><Prop asset="shelter" position={[3.8, 0, 5.3]} /></>}
        </Suspense>
        <ReviewCamera view={view} native={native} />
        <OrbitControls makeDefault target={[0, 1.3, 0]} minDistance={5} maxDistance={60} maxPolarAngle={Math.PI / 2.1} />
      </Canvas>
    </div>
  </main>;
}
