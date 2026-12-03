"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useState } from "react";
import type { Group } from "three";
import { RESIDENT_IDS, RESIDENT_NAMES, type ResidentId } from "@/constants/world/residents";
import { walkSurfaceHeight } from "@/constants/world";
import { RIVER_BENCH, RIVER_GATE } from "@/constants/world/riverWalk";
import { PLAYER_ANIM } from "@/constants/playerAnimations";
import { nearestResident, residentAt, residentScene, type Greeting } from "@/domain/residents";
import { FINDS } from "@/domain/souvenirs";
import { STRIDE_V92_REMI_MODEL, STRIDE_V92_REPA_MODEL } from "@/lib/player/canonModelProfiles";
import type { PlayerModelProfile } from "@/domain/player/modelProfile";
import { GRAPHICS_PRESETS } from "@/constants/rendering";
import { useGraphicsStore } from "@/stores/graphicsStore";
import { lastGreeting } from "@/runtime/residentGreetings";
import { syncVillageClock, villageNow } from "@/runtime/villageClock";
import { worldFrameState } from "@/runtime/worldFrameState";
import { useSouvenirs } from "@/stores/souvenirStore";
import { PandaBody, usePandaModel } from "./PandaModel";

const profiles = { repa: STRIDE_V92_REPA_MODEL, remi: STRIDE_V92_REMI_MODEL };
const handheldProfiles = {
  repa: { ...profiles.repa, urls: ["/models/player/canon-stride-v9.2/distance/Repa.glb"] },
  remi: { ...profiles.remi, urls: ["/models/player/canon-stride-v9.2/distance/Remi.glb"] },
};

function Resident({ id, profile }: { id: ResidentId; profile: PlayerModelProfile }) {
  const group = useRef<Group>(null!);
  const shadows = useGraphicsStore(s => GRAPHICS_PRESETS[s.quality].shadows);
  const model = usePandaModel(group, true, profile);
  const [caption, setCaption] = useState<string | null>(null);
  const visibleCaption = useRef<string | null>(null);
  const lastShadow = useRef(0);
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
    group.current.position.set(pose.x, walkSurfaceHeight(pose.x, pose.z), pose.z);
    group.current.rotation.y = pose.ry;
    const distance = state.camera.position.distanceToSquared(group.current.position);
    group.current.visible = distance < 75 * 75;
    const authoredWalkSpeed = profile.speeds?.walk ?? 2.8;
    const walkingPace = pose.action === PLAYER_ANIM.WALK ? pose.speed / authoredWalkSpeed : 1;
    if (group.current.visible) {
      const authoredSeconds = pose.action === PLAYER_ANIM.WALK
        ? pose.walkDistance / authoredWalkSpeed : pose.actionSeconds;
      const resume = lastVisibleTime.current === null || Math.abs(now - lastVisibleTime.current) > 350;
      model.playResidentAction(pose.action, walkingPace, authoredSeconds, resume);
      lastVisibleTime.current = now;
    } else {
      lastVisibleTime.current = null;
    }
    // Nearby moving characters participate in the existing cached sun shadows.
    if (shadows && distance < 30 * 30 && state.clock.elapsedTime - lastShadow.current > 0.22 && pose.action !== PLAYER_ANIM.IDLE) {
      lastShadow.current = state.clock.elapsedTime;
      worldFrameState.invalidateShadows();
    }
    const me = worldFrameState.player;
    const next = Math.hypot(me.x - pose.x, me.z - pose.z) <= 12 ? pose.line : null;
    if (visibleCaption.current !== next) { visibleCaption.current = next; setCaption(next); }
  });
  return <group ref={group} dispose={null} name={RESIDENT_NAMES[id]}>
    <PandaBody {...model} action={model.getCurrentAction()} castShadow={shadows} fakeShadow={!shadows} />
    {caption !== null && <Html position={[0, 2.95, 0]} center zIndexRange={[16, 10]} style={{ pointerEvents: "none" }}>
      <div className="resident-caption"><span>{RESIDENT_NAMES[id]}</span>{caption && <p>{caption}</p>}</div>
    </Html>}
  </group>;
}

function ResidentModels({ entryReady }: { entryReady: boolean }) {
  const getThree = useThree(state => state.get);
  const [arrival] = useState(() => {
    const handheld = getThree().size.width <= 740 || window.matchMedia?.("(pointer: coarse)").matches;
    const models = handheld ? handheldProfiles : profiles;
    const now = villageNow();
    return RESIDENT_IDS.map(id => {
      const { x, z } = residentAt(id, now);
      return { id, profile: models[id], distance: Math.hypot(x - RIVER_GATE.x, z - RIVER_GATE.z) };
    }).sort((a, b) => a.distance - b.distance);
  });
  return arrival.map(({ id, profile }, index) => (index === 0 || entryReady) && (
    <Suspense key={id} fallback={null}><Resident id={id} profile={profile} /></Suspense>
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
  return <><ResidentModels entryReady={entryReady} /><FoundObjects /></>;
}
