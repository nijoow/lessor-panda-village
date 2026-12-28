"use client";

import { PORCH_LAMP } from "@/constants/world/workshop";
import assets from "@/constants/assets.json";
import type { HousePlacement } from "@/constants/world/types";
import { clayRoof } from "./environment/clayRoof";

import { useGLTF } from "@react-three/drei";
import { useCameraOccluder } from "@/hooks/useCameraOccluder";

interface Props {
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  roof?: HousePlacement["roof"];
}

export const House = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  roof,
}: Props) => {
  const { scene } = useGLTF(assets.scenery.house.url);

  // 지오메트리만 꺼내 쓰면 GLB 노드 자체의 변환이 사라진다.
  // meshopt 양자화는 정점을 정규화 범위로 굽고 노드 스케일로 원래 크기를
  // 복원하므로, 씬을 통째로 복제해야 압축 전후 크기가 같게 유지된다.
  const model = useCameraOccluder(
    scene,
    `${position.join(",")}:${rotation.join(",")}:${scale}`,
    roof === "terracotta" ? clayRoof : undefined,
  );

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {/* Keep the cached GLB, but let R3F release the porch lamp on exit. */}
      <primitive object={model} dispose={null} />
      {roof === "terracotta" && <group position={PORCH_LAMP}>
        <mesh><cylinderGeometry args={[0.057, 0.065, 0.13, 8]} />
          <meshStandardMaterial color="#ffdd94" emissive="#ffc673" emissiveIntensity={2.2} /></mesh>
        <mesh position-y={0.085}><coneGeometry args={[0.09, 0.075, 8]} /><meshStandardMaterial color="#684735" /></mesh>
      </group>}
    </group>
  );
};

useGLTF.preload(assets.scenery.house.url);
