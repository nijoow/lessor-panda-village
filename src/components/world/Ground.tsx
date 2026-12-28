"use client";

import { useTexture } from "@react-three/drei";
import { GROUND_TEXTURES } from "@/constants/villageEntryAssets";
import * as THREE from "three";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useGroundTap } from "@/hooks/useGroundTap";
import {
  GROUND_SIZE,
} from "@/constants/world";

import { buildGroundGeometry } from "./environment/groundGeometry";

const GRASS_REPEAT_PER_UNIT = 42 / 170;

// ---------- 클릭 지점 표시 마커 컴포넌트 ----------
// setState 대신 ref로 직접 조작하여 매 프레임 리렌더/geometry 재생성을 방지
const ClickMarker = ({ position }: { position: THREE.Vector3 }) => {
  const meshRef = useRef<THREE.Mesh>(null!);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null!);
  const anim = useRef({ opacity: 1, scale: 0.5 });

  useFrame((_state, delta) => {
    const a = anim.current;
    if (a.opacity <= 0) return;

    a.opacity = Math.max(0, a.opacity - delta * 2);
    a.scale += delta * 2.5;

    materialRef.current.opacity = a.opacity;
    meshRef.current.scale.setScalar(a.scale);
    meshRef.current.visible = a.opacity > 0;
  });

  return (
    <mesh
      ref={meshRef}
      position={[position.x, position.y + 0.06, position.z]}
      rotation-x={-Math.PI / 2}
      scale={0.5}
    >
      <ringGeometry args={[0.4, 0.5, 32]} />
      <meshBasicMaterial
        ref={materialRef}
        color="#ffffff"
        transparent
        opacity={1}
        depthWrite={false}
      />
    </mesh>
  );
};

export const Ground = ({ disableClick }: { disableClick?: boolean }) => {
  const [groundMap, detailMap] = useTexture(GROUND_TEXTURES);
  const [clickPos, setClickPos] = useState<THREE.Vector3 | null>(null);
  const [albedo, detail] = useMemo(() => {
    const albedo = groundMap.clone();
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.anisotropy = 4;
    const detail = detailMap.clone();
    detail.colorSpace = THREE.NoColorSpace;
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
    detail.repeat.set(GROUND_SIZE.width * GRASS_REPEAT_PER_UNIT, GROUND_SIZE.depth * GRASS_REPEAT_PER_UNIT);
    detail.anisotropy = 8;
    return [albedo, detail];
  }, [groundMap, detailMap]);
  useEffect(() => () => { albedo.dispose(); detail.dispose(); }, [albedo, detail]);

  const groundTap = useGroundTap(disableClick, setClickPos);
  const geometry = useMemo(() => buildGroundGeometry(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      {/* 메인 잔디 바닥 - 클릭 감지용 */}
      <mesh
        geometry={geometry}
        receiveShadow
        {...groundTap}
        onContextMenu={(e) => e.nativeEvent.preventDefault()}
      >
        <meshStandardMaterial
          map={albedo}
          aoMap={detail}
          aoMapIntensity={0.39}
          roughness={0.85}
        />
      </mesh>

      {/* 클릭 마커 표시 (위치가 바뀔 때마다 key를 사용하여 리셋) */}
      {clickPos && (
        <ClickMarker key={`${clickPos.x}-${clickPos.z}`} position={clickPos} />
      )}

    </group>
  );
};
