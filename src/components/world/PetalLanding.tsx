"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D } from "three";
import { RIVER_SURFACE_Y } from "@/constants/world/riverbanks";
import { PETAL_LANDING_CENTER, petalCoursePoint, petalLaunchPosition } from "@/constants/world/petalLanding";
import { getPetalCurrent, PETAL_FLIGHT_MS, PETAL_TARGET_POSITION, samplePetalRun } from "@/domain/petalBoat";
import { worldFrameState } from "@/runtime/worldFrameState";
import { usePetalBoatStore } from "@/stores/petalBoatStore";
import { makeLaunchBank, makePetalBasket, makePlayablePetalBoat } from "./environment/petalLandingGeometry";

const receiver = petalCoursePoint(PETAL_TARGET_POSITION, 1);
const FLOW_PETALS = 5;

export function PetalLanding({ isNight }: { isNight: boolean }) {
  const hull = useRef<Group>(null!);
  const basket = useRef<Mesh>(null!);
  const wake = useRef<Mesh>(null!);
  const foam = useRef<MeshBasicMaterial>(null!);
  const flowerDrift = useRef<InstancedMesh>(null!);
  const travel = useRef(0);
  const assets = useMemo(() => ({
    bank: makeLaunchBank(), boat: makePlayablePetalBoat(), basket: makePetalBasket(),
    matrix: new Object3D(),
  }), []);
  useEffect(() => () => {
    assets.bank.dispose();
    assets.boat.dispose();
    assets.basket.dispose();
    usePetalBoatStore.getState().reset();
  }, [assets]);

  useFrame((_, delta) => {
    const now = performance.now(), seconds = now / 1000;
    const { x, z } = worldFrameState.player;
    const state = usePetalBoatStore.getState();
    state.setLaunchPosition(petalLaunchPosition(x, z));
    state.advance(now);
    const { run, lastRun, result, launchPosition } = usePetalBoatStore.getState();
    const close = Math.hypot(x - PETAL_LANDING_CENTER.x, z - PETAL_LANDING_CENTER.z) < 19;
    flowerDrift.current.visible = close;

    // The speed of these petals gives the same current reading as the launch.
    if (close) {
      const drift = run?.drift ?? getPetalCurrent(now).drift;
      travel.current += Math.min(delta, 0.1) * drift * 0.83;
      for (let i = 0; i < FLOW_PETALS; i++) {
        const fraction = (travel.current + i / FLOW_PETALS) % 1;
        const p = petalCoursePoint(fraction, 0.27 + 0.12 * (i % 4));
        const fade = Math.min(1, fraction * 15, (1 - fraction) * 15);
        const mark = assets.matrix;
        mark.position.set(p.x, RIVER_SURFACE_Y + 0.015, p.z);
        mark.scale.set(0.072 * fade, 0.018, 0.14 * fade);
        mark.rotation.set(0, 0.5 * Math.sin(i * 1.7 + seconds), 0.07);
        mark.updateMatrix();
        flowerDrift.current.setMatrixAt(i, mark.matrix);
      }
      flowerDrift.current.instanceMatrix.needsUpdate = true;
    }

    const landedAge = lastRun ? (now - lastRun.startedAt - PETAL_FLIGHT_MS) / 1000 : Infinity;
    const landed = result !== null && landedAge >= 0 && landedAge < 1.45;
    const caught = result === "caught";
    const boatRun = run ?? (caught || landed ? lastRun : null);
    const sample = boatRun && samplePetalRun(boatRun, now);
    const position = sample?.position ?? launchPosition;
    const bounce = landed && caught ? Math.sin(landedAge * 10) * Math.exp(-4 * landedAge) : 0;
    basket.current.rotation.x = bounce * 0.19;
    basket.current.position.y = RIVER_SURFACE_Y + bounce * 0.10;
    hull.current.visible = position !== null;
    wake.current.visible = position !== null && (run !== null || landed);
    if (position === null) return;

    const progress = sample?.progress ?? 0;
    // Ease even an edge catch into the basket, then hold it there until the next launch.
    const settle = caught ? Math.min(1, landedAge / 0.35) : 0;
    const offset = caught ? (PETAL_TARGET_POSITION - position) * settle : landed ? landedAge * 0.055 : 0;
    const point = petalCoursePoint(position + offset, progress);
    const bob = Math.sin(seconds * 3 + progress * 3);
    const fade = landed && !caught ? Math.min(1, (1.45 - landedAge) / 0.45) : 1;
    hull.current.position.set(point.x, RIVER_SURFACE_Y + 0.028 + bob * 0.013, point.z);
    // The bow angles downstream in the fast middle section, then straightens.
    const heading = -Math.PI / 2 + (boatRun?.drift ?? 0) * 1.8 * Math.sin(Math.PI * progress);
    hull.current.rotation.set(bob * 0.034, heading, 0.058 * Math.sin(seconds * 4));
    hull.current.scale.setScalar(fade * (1 - 0.25 * settle));
    if (wake.current.visible) {
      const size = landed ? 0.62 + landedAge * 0.50 : 0.52 + 0.04 * bob;
      wake.current.position.set(point.x + (run ? 0.20 : 0), RIVER_SURFACE_Y + 0.018, point.z);
      wake.current.scale.set(size, size * (run ? 0.65 : 0.92), 1);
      foam.current.opacity = (landed ? 0.36 * (1 - landedAge / 1.45) : 0.41) * fade;
    }
  });
  return <group name="꽃잎 배 나루">
    <mesh geometry={assets.bank} receiveShadow>
      <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.9} />
    </mesh>
    <mesh ref={basket} geometry={assets.basket} position={[receiver.x, RIVER_SURFACE_Y, receiver.z]} name="꽃바구니">
      <meshStandardMaterial vertexColors side={DoubleSide} emissive="#ffc48a" emissiveIntensity={isNight ? 0.25 : 0} roughness={0.86} />
    </mesh>
    <instancedMesh ref={flowerDrift} args={[undefined, undefined, FLOW_PETALS]} frustumCulled={false} visible={false} name="물살에 흐르는 꽃잎">
      <icosahedronGeometry args={[1, 0]} /><meshStandardMaterial color="#f3c5bb" emissive="#ffb6bb" emissiveIntensity={isNight ? 0.35 : 0} roughness={0.78} />
    </instancedMesh>
    <group ref={hull} visible={false} name="방문객의 꽃잎 배">
      <mesh geometry={assets.boat}><meshStandardMaterial vertexColors side={DoubleSide} emissive="#ffb4c3" emissiveIntensity={isNight ? 0.28 : 0} roughness={0.76} /></mesh>
    </group>
    <mesh ref={wake} visible={false} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
      <ringGeometry args={[0.94, 1, 36]} />
      <meshBasicMaterial ref={foam} color="#f1f1cd" transparent depthWrite={false} />
    </mesh>
  </group>;
}
