"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, type Group } from "three";
import { buildFerry, buildMooring } from "./marsh/ferryGeometry";
import { FERRY_MOORINGS, VILLAGE_QUAY } from "@/constants/world/marsh";

export function FerryBoat({ place }: { place: keyof typeof FERRY_MOORINGS }) {
  const { x, z, waterY } = FERRY_MOORINGS[place];
  const boat = useRef<Group>(null!);
  const hull = useMemo(() => buildFerry(), []);
  const post = useMemo(() => buildMooring(), []);
  useEffect(
    () => () => {
      hull.dispose();
      post.dispose();
    },
    [hull, post],
  );
  useFrame(({ clock }) => {
    boat.current.position.y = waterY + 0.03 * Math.sin(clock.elapsedTime * 1.35);
    boat.current.rotation.z = 0.022 * Math.sin(clock.elapsedTime);
  });
  return (
    <group position={[x, 0, z]} name="저녁 나룻배">
      <mesh geometry={post} position-y={waterY}>
        <meshStandardMaterial vertexColors />
      </mesh>
      <group ref={boat} position-y={waterY}>
        <mesh geometry={hull}>
          <meshStandardMaterial vertexColors side={DoubleSide} />
        </mesh>
        <mesh position={[0, 1.095, -1.43]} scale={[0.17, 0.19, 0.17]}>
          <sphereGeometry args={[1, 12, 6]} />
          <meshBasicMaterial color="#ffce88" />
        </mesh>
      </group>
    </group>
  );
}

export function VillageQuay() {
  return (
    <group position={[VILLAGE_QUAY.x - 1.45, 0, VILLAGE_QUAY.z]}>
      <mesh position-y={0.16}>
        <boxGeometry args={[1.9, 0.16, 2.2]} />
        <meshStandardMaterial color="#a37c56" />
      </mesh>
      {[-1, 1].map((z) => (
        <mesh key={z} position={[-0.86, 0.23, z]}>
          <cylinderGeometry args={[0.1, 0.13, 0.83, 7]} />
          <meshStandardMaterial color="#795a47" />
        </mesh>
      ))}
    </group>
  );
}
