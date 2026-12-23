"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, Shape, type Group } from "three";
import { WIND_CHIME } from "@/constants/world/village";
import { bellStrike, bellVolume, gustAge, villageGust } from "@/domain/windChime";
import { audio } from "@/lib/audio";
import { worldFrameState } from "@/runtime/worldFrameState";

const leaf = new Shape();
leaf.moveTo(0, 0);
leaf.bezierCurveTo(-0.14, -0.15, -0.07, -0.32, 0.04, -0.46);
leaf.quadraticCurveTo(0.16, -0.12, 0, 0);

export function WindChime() {
  const bell = useRef<Group>(null!);
  const pendulum = useRef<Group>(null!);
  const previous = useRef<number | null>(null);
  useEffect(() => {
    const silence = () => {
      previous.current = null;
      audio.silenceEaveBell();
    };
    document.addEventListener("visibilitychange", silence);
    return () => {
      document.removeEventListener("visibilitychange", silence);
      silence();
    };
  }, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const gust = villageGust(t);
    const age = Math.max(0, gustAge(t) - 0.7);
    const swing = Math.sin(age * 7) * Math.exp(-age * 1.15);
    bell.current.rotation.z = Math.sin(t * 1.6) * 0.023 + gust * 0.14 + swing * 0.09;
    pendulum.current.rotation.z = Math.sin(t * 2.3) * 0.04 + gust * 0.34 - swing * 0.29;
    pendulum.current.rotation.y = Math.sin(t * 1.9) * 0.23 + gust * 0.7;
    if (document.hidden) return;
    const { x, z } = worldFrameState.player;
    audio.updateEaveBell(bellVolume(x, z), bellStrike(previous.current ?? t, t));
    previous.current = t;
  });

  return <group ref={bell} position={[WIND_CHIME.x, WIND_CHIME.y, WIND_CHIME.z]}>
    <mesh position-y={-0.24}>
      <cylinderGeometry args={[0.018, 0.018, 0.48, 6]} /><meshStandardMaterial color="#765039" />
    </mesh>
    <mesh position-y={-0.58}>
      <cylinderGeometry args={[0.12, 0.35, 0.28, 20, 1, true]} />
      <meshStandardMaterial color="#b88c51" metalness={0.45} roughness={0.37} side={DoubleSide} />
    </mesh>
    <mesh position-y={-0.72} rotation-x={Math.PI / 2}>
      <torusGeometry args={[0.35, 0.026, 6, 24]} /><meshStandardMaterial color="#e7c98a" />
    </mesh>
    <group ref={pendulum} position-y={-0.47}>
      <mesh position-y={-0.32}>
        <cylinderGeometry args={[0.015, 0.015, 0.64, 6]} /><meshStandardMaterial color="#765039" />
      </mesh>
      <mesh position-y={-0.29}>
        <sphereGeometry args={[0.073, 10, 6]} /><meshStandardMaterial color="#88562e" />
      </mesh>
      <mesh position-y={-0.64}>
        <shapeGeometry args={[leaf]} /><meshStandardMaterial color="#75975e" side={DoubleSide} />
      </mesh>
    </group>
  </group>;
}
