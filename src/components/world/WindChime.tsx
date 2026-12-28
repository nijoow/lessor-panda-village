"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, Shape, Vector2, type Group } from "three";
import { WIND_CHIME } from "@/constants/world/village";
import { bellRecoil, bellStrike, bellVolume, pendulumAngle, villageGust } from "@/domain/windChime";
import { audio } from "@/lib/audio";
import { worldFrameState } from "@/runtime/worldFrameState";

// A flared bronze bell with a narrow rolled lip, clear of the cottage wall.
const shell = [
  [0, 0], [.08, -.015], [.129, -.056], [.161, -.117],
  [.178, -.22], [.207, -.294], [.233, -.326], [.237, -.349],
  [.217, -.351], [.197, -.328],
].map(([r, y]) => new Vector2(r, y));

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
    bell.current.rotation.z = Math.sin(t * 1.6) * 0.023 + gust * 0.14 + bellRecoil(t) * 0.09;
    pendulum.current.rotation.z = pendulumAngle(t);
    pendulum.current.rotation.y = Math.sin(t * 1.9) * 0.23 + gust * 0.7;
    if (document.hidden) return;
    const { x, z } = worldFrameState.player;
    audio.updateEaveBell(bellVolume(x, z), bellStrike(previous.current ?? t, t));
    previous.current = t;
  });

  return <group ref={bell} position={[WIND_CHIME.x, WIND_CHIME.y, WIND_CHIME.z]}>
    <mesh position-y={-0.32}>
      <cylinderGeometry args={[0.018, 0.018, 0.64, 6]} /><meshStandardMaterial color="#765039" />
    </mesh>
    <mesh position-y={-0.64}>
      <latheGeometry args={[shell, 20]} />
      <meshStandardMaterial color="#cc9050" metalness={0.36} roughness={0.41} side={DoubleSide} />
    </mesh>
    <group ref={pendulum} position-y={-0.65}>
      <mesh position-y={-0.32}>
        <cylinderGeometry args={[0.015, 0.015, 0.64, 6]} /><meshStandardMaterial color="#765039" />
      </mesh>
      <mesh position-y={-0.34}>
        <sphereGeometry args={[0.073, 10, 6]} /><meshStandardMaterial color="#88562e" />
      </mesh>
      <mesh position-y={-0.64}>
        <shapeGeometry args={[leaf]} /><meshStandardMaterial color="#75975e" side={DoubleSide} />
      </mesh>
    </group>
  </group>;
}
