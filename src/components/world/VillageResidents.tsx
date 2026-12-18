"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { startTransition, Suspense, useEffect, useRef, useState } from "react";
import type { Group } from "three";
import { RESIDENT_IDS, RESIDENT_NAMES, type ResidentId } from "@/constants/world/residents";
import { walkSurfaceHeight } from "@/constants/world";
import { RIVER_BENCH, RIVER_GATE } from "@/constants/world/riverWalk";
import { PLAYER_ANIM, RESIDENT_GESTURES, type ResidentGesture } from "@/constants/playerAnimations";
import { GREETING_RANGE, nearestResident, residentAt, residentScene, type Greeting } from "@/domain/residents";
import { petalCoursePoint } from "@/constants/world/petalLanding";
import { PETAL_FLIGHT_MS, PETAL_TARGET_POSITION } from "@/domain/petalBoat";
import { usePetalBoatStore } from "@/stores/petalBoatStore";
import { FINDS } from "@/domain/souvenirs";
import { ATELIER_RESIDENT_MODELS, residentTier, type ResidentTier } from "@/lib/player/atelierModelProfiles";
import { GRAPHICS_PRESETS } from "@/constants/rendering";
import { useGraphicsStore } from "@/stores/graphicsStore";
import { photoActive, usePhotoStore } from "@/stores/photoStore";
import { lastGreeting } from "@/runtime/residentGreetings";
import { syncVillageClock, villageNow } from "@/runtime/villageClock";
import { worldFrameState } from "@/runtime/worldFrameState";
import { useSouvenirs } from "@/stores/souvenirStore";
import { PandaBody, usePandaModel } from "./PandaModel";

const petalBasket = petalCoursePoint(PETAL_TARGET_POSITION, 1);

function Resident({
  id,
  initialTier,
  entryReady,
  broadcastGreeting,
}: {
  id: ResidentId;
  initialTier: ResidentTier;
  entryReady: boolean;
  broadcastGreeting: (value: Greeting) => void;
}) {
  const [tier, setTier] = useState(initialTier);
  const requestedTier = useRef(initialTier);
  const profile = ATELIER_RESIDENT_MODELS[id][tier];
  const photographing = usePhotoStore(photoActive);
  const group = useRef<Group>(null!);
  const shadows = useGraphicsStore(s => GRAPHICS_PRESETS[s.quality].shadows);
  const model = usePandaModel(group, true, profile);
  const [caption, setCaption] = useState<string | null>(null);
  const visibleCaption = useRef<string | null>(null);
  const [near, setNear] = useState(false);
  const wasNear = useRef(false);
  const [menu, setMenu] = useState(false);
  const nameButton = useRef<HTMLButtonElement>(null);
  const lastShadow = useRef(0);
  const shadowSettlesAt = useRef(0);
  const lastVisibleTime = useRef<number | null>(null);
  // A resident can arrive while the visitor and sun are both stationary.
  useEffect(() => {
    if (!shadows) return;
    worldFrameState.invalidateShadows();
    return worldFrameState.invalidateShadows;
  }, [shadows]);
  useFrame((state) => {
    const now = villageNow();
    const pose = residentScene(id, now, lastGreeting(id));
    // Remi can notice a catch from her usual route without leaving other visitors.
    if (id === "remi" && !pose.line && Math.hypot(pose.x - petalBasket.x, pose.z - petalBasket.z) < 8.5) {
      const { lastRun, result } = usePetalBoatStore.getState();
      if (result === "caught" && lastRun) {
        const age = (performance.now() - lastRun.startedAt - PETAL_FLIGHT_MS) / 1000;
        if (age >= 0.15 && age < 2.1) {
          pose.line = "쏙 들어갔다!";
          if (pose.action === PLAYER_ANIM.IDLE) {
            const face = Math.atan2(petalBasket.x - pose.x, petalBasket.z - pose.z);
            const weight = Math.min(1, (age - 0.15) * 4, (2.1 - age) * 3);
            pose.ry += weight * Math.atan2(Math.sin(face - pose.ry), Math.cos(face - pose.ry));
            pose.action = PLAYER_ANIM.WAVE;
            pose.actionSeconds = age - 0.15;
          }
        }
      }
    }
    if (photographing && id === "remi") {
      const waving = pose.action === PLAYER_ANIM.WAVE;
      if (usePhotoStore.getState().waving !== waving) usePhotoStore.setState({ waving });
    }
    group.current.position.set(pose.x, walkSurfaceHeight(pose.x, pose.z) + pose.height, pose.z);
    group.current.rotation.y = pose.ry;
    const distance = state.camera.position.distanceToSquared(group.current.position);
    group.current.visible = distance < 75 * 75;
    if (entryReady && initialTier === "hero" && group.current.visible) {
      const desired = residentTier(requestedTier.current, distance);
      if (requestedTier.current !== desired) {
        requestedTier.current = desired;
        // Keep the current rig on screen while the other GLB loads.
        startTransition(() => setTier(desired));
      }
    }
    const authoredWalkSpeed = profile.speeds?.walk ?? 2.8;
    const walkingPace = pose.action === PLAYER_ANIM.WALK ? pose.speed / authoredWalkSpeed : 1;
    if (group.current.visible) {
      const authoredSeconds = pose.action === PLAYER_ANIM.WALK
        ? pose.walkDistance / authoredWalkSpeed : pose.actionSeconds;
      const resume = lastVisibleTime.current === null || Math.abs(now - lastVisibleTime.current) > 350;
      model.playResidentAction(pose.action, walkingPace, authoredSeconds, resume, pose.standingUp);
      lastVisibleTime.current = now;
    } else {
      lastVisibleTime.current = null;
    }
    // Nearby moving characters participate in the existing cached sun shadows.
    if (pose.action !== PLAYER_ANIM.IDLE || pose.standingUp) shadowSettlesAt.current = state.clock.elapsedTime + 0.65;
    if (shadows && distance < 30 * 30 && state.clock.elapsedTime - lastShadow.current > 0.22 && state.clock.elapsedTime < shadowSettlesAt.current) {
      lastShadow.current = state.clock.elapsedTime;
      worldFrameState.invalidateShadows();
    }
    const me = worldFrameState.player;
    const separation = Math.hypot(me.x - pose.x, me.z - pose.z);
    const close = separation <= GREETING_RANGE;
    if (close !== wasNear.current) {
      wasNear.current = close;
      setNear(close);
      if (!close) setMenu(false);
    }
    const next = separation <= 12 ? pose.line : null;
    if (visibleCaption.current !== next) { visibleCaption.current = next; setCaption(next); }
  });
  function cue(gesture: ResidentGesture) {
    const at = villageNow(), me = worldFrameState.player;
    const target = residentAt(id, at);
    if (Math.hypot(me.x - target.x, me.z - target.z) <= GREETING_RANGE)
      broadcastGreeting({ resident: id, at, x: me.x, z: me.z, gesture });
    setMenu(false);
    nameButton.current?.focus();
  }
  return <group ref={group} dispose={null} name={RESIDENT_NAMES[id]}>
    <PandaBody {...model} action={model.getCurrentAction()} castShadow={shadows} fakeShadow={!shadows} />
    {!photographing && caption !== null && <Html position={[0, 2.95, 0]} center zIndexRange={[16, 10]} style={{ pointerEvents: "none" }}>
      <div className="resident-caption" onBlur={event => {
        if (menu && !event.currentTarget.contains(event.relatedTarget)) setMenu(false);
      }} onKeyDown={event => {
        if (event.key === "Escape" && menu) { event.stopPropagation(); setMenu(false); nameButton.current?.focus(); }
      }}>
        {near ? <button type="button" className="resident-name-control" ref={nameButton}
          onClick={() => setMenu(!menu)} aria-label={`${RESIDENT_NAMES[id]} 동작 고르기`}
          aria-expanded={menu} aria-controls={`resident-gestures-${id}`}>{RESIDENT_NAMES[id]} ▾</button>
          : <span>{RESIDENT_NAMES[id]}</span>}
        {near && menu && <div className="resident-actions" role="group" id={`resident-gestures-${id}`}
          aria-label={`${RESIDENT_NAMES[id]} 동작`}>
          <button type="button" onClick={() => cue("stretch")}>{RESIDENT_GESTURES.stretch.label}</button>
          <button type="button" onClick={() => cue("lookAround")}>{RESIDENT_GESTURES.lookAround.label}</button>
        </div>}
        {caption && !menu && <p role="status">{caption}</p>}
      </div>
    </Html>}
  </group>;
}

function ResidentModels({
  entryReady,
  broadcastGreeting,
}: {
  entryReady: boolean;
  broadcastGreeting: (value: Greeting) => void;
}) {
  const getThree = useThree(state => state.get);
  const [arrival] = useState(() => {
    const tier: ResidentTier = getThree().size.width <= 740 || window.matchMedia?.("(pointer: coarse)").matches ? "compact" : "hero";
    const now = villageNow();
    return RESIDENT_IDS.map(id => {
      const { x, z } = residentAt(id, now);
      return { id, tier, distance: Math.hypot(x - RIVER_GATE.x, z - RIVER_GATE.z) };
    }).sort((a, b) => a.distance - b.distance);
  });
  return arrival.map(({ id, tier }, index) => (index === 0 || entryReady) && (
    <Suspense key={id} fallback={null}>
      <Resident id={id} initialTier={tier} entryReady={entryReady} broadcastGreeting={broadcastGreeting} />
    </Suspense>
  ));
}

function FoundObjects() {
  const owned = useSouvenirs(s => s.owned);
  return <>{FINDS.map(item => owned.includes(item.id) ? null : (
    <group key={item.id} position={[item.x, 0.05, item.z]} name={item.id}>
      {item.id === "pebble" ? <>
        <mesh position={[0, 0.13, 0]} scale={[0.42, 0.19, 0.28]} rotation={[0.08, 0.44, 0.05]}>
          <icosahedronGeometry args={[1, 2]} /><meshStandardMaterial color="#767f79" roughness={0.77} />
        </mesh>
        <mesh position={[0.06, 0.13, 0]} rotation={[0.38, 1.33, 0.13]} scale={[0.28, 0.19, 1]}>
          <torusGeometry args={[1, 0.065, 6, 24]} /><meshStandardMaterial color="#e9d9ad" />
        </mesh>
      </> : <group rotation={[0, -0.7, -0.16]}>
        <mesh position={[0, 0.21, 0]} rotation={[0, 0, -0.85]} scale={[0.12, 0.45, 0.055]}>
          <octahedronGeometry args={[1, 1]} /><meshStandardMaterial color="#a6b56a" />
        </mesh>
        <mesh position={[-0.22, 0.07, 0]} rotation={[0, 0, -0.9]}>
          <cylinderGeometry args={[0.014, 0.02, 0.33, 6]} /><meshStandardMaterial color="#b79f62" />
        </mesh>
      </group>}
    </group>
  ))}</>;
}

export function VillageResidents({ broadcastGreeting, entryReady }: {
  broadcastGreeting: (value: Greeting) => void;
  entryReady: boolean;
}) {
  const waved = useRef(false);
  const seatedSince = useRef<number | null>(null);
  const nextCheck = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (!document.hidden) void syncVillageClock(controller.signal);
    };
    refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useFrame((state) => {
    const now = villageNow(), me = worldFrameState.player;
    const waving = me.anim === PLAYER_ANIM.WAVE;
    const bag = useSouvenirs.getState();
    if (waving && !waved.current) {
      const resident = nearestResident(me.x, me.z, now);
      if (resident) {
        broadcastGreeting({ resident, at: now, x: me.x, z: me.z });
        bag.collect("sticker");
      }
    }
    waved.current = waving;
    if (state.clock.elapsedTime < nextCheck.current) return;
    nextCheck.current = state.clock.elapsedTime + 0.15;
    for (const item of FINDS) {
      if (Math.hypot(me.x - item.x, me.z - item.z) < 1.25) bag.collect(item.id);
    }
    const repa = residentAt("repa", now);
    if (me.anim === PLAYER_ANIM.SIT && Math.hypot(me.x - RIVER_BENCH.x, me.z - RIVER_BENCH.z) < 2 &&
        Math.hypot(me.x - repa.x, me.z - repa.z) < 5.2) {
      seatedSince.current ??= now;
      if (now - seatedSince.current >= 2200) bag.collect("postcard");
    } else seatedSince.current = null;
  });
  return <><ResidentModels entryReady={entryReady} broadcastGreeting={broadcastGreeting} /><FoundObjects /></>;
}
