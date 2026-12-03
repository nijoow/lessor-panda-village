"use client";

import assets from "@/constants/assets.json";
import { SIGN_FONT } from "@/constants/villageBrand";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useGLTF, Text } from "@react-three/drei";
import { useCameraOccluder } from "@/hooks/useCameraOccluder";
import { BENCH_SPEC, RIVER_BENCH_SPEC } from "@/constants/world/objects";
import {
  BridgePlacement,
  LandmarkTreePlacement,
  SignPlacement,
} from "@/constants/world";
import { buildBridgeGeometry } from "./bridgeGeometry";
import { buildBenchTimber, buildLanternStonework, buildTrailSign } from "./walkFurnitureGeometry";

// ---------- 거대 고목 (Ancient Tree - 제공된 GLB 모델) ----------
export const AncientTree = ({
  placement,
}: {
  placement: LandmarkTreePlacement;
}) => {
  const { scene } = useGLTF(assets.scenery.tree.url);

  const treeModel = useCameraOccluder(
    scene,
    `${placement.x},${placement.y},${placement.z}:${placement.rotation}:${placement.scale}`,
  );

  return (
    <primitive
      object={treeModel}
      dispose={null}
      position={[placement.x, placement.y, placement.z]}
      scale={placement.scale}
      rotation={[0, placement.rotation, 0]}
    />
  );
};

// ---------- 벤치 (마을 쉼터) ----------
// Open the back of the seat around the resident's curled tail.
function makeRiverSeat() {
  const outline = new THREE.Shape();
  const edge = RIVER_BENCH_SPEC.width / 2, back = BENCH_SPEC.depth / 2;
  const x = RIVER_BENCH_SPEC.seats.repa.slot;
  outline.moveTo(-edge, back);
  outline.lineTo(x + 0.32, back);
  outline.bezierCurveTo(x + 0.10, 0.24, x + 0.02, -0.06, x + 0.10, -0.25);
  outline.bezierCurveTo(x + 0.14, -0.38, x + 0.58, -0.35, x + 0.78, -0.27);
  outline.bezierCurveTo(x + 1.02, -0.18, x + 1.20, 0.12, x + 1.32, back);
  outline.lineTo(edge, back);
  outline.lineTo(edge, -0.14);
  outline.lineTo(edge - 0.10, -back);
  outline.lineTo(-edge, -back);
  outline.closePath();
  return new THREE.ExtrudeGeometry(outline, {
    depth: 0.1, bevelEnabled: false, curveSegments: 8,
  }).rotateX(-Math.PI / 2);
}
const riverSeat = makeRiverSeat();
const riverBenchFrame = buildBenchTimber(true);
const villageBenchFrame = buildBenchTimber(false);
const lanternStone = buildLanternStonework();
const trailSign = buildTrailSign();
const furnitureMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 });
const riverSeatMaterial = new THREE.MeshStandardMaterial({ color: "#bd8858", roughness: 0.87 });

export const Bench = ({
  position,
  rotation = 0,
  sharedWithRepa = false,
}: {
  position: [number, number, number];
  rotation?: number;
  sharedWithRepa?: boolean;
}) => {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {sharedWithRepa && <mesh castShadow receiveShadow geometry={riverSeat} material={riverSeatMaterial}
        position={[0, RIVER_BENCH_SPEC.seatTop - 0.1, 0]} />}
      <mesh geometry={sharedWithRepa ? riverBenchFrame : villageBenchFrame}
        material={furnitureMaterial} castShadow receiveShadow />
    </group>
  );
};

// ---------- 나무 표지판 ----------
export const Signpost = ({ sign }: { sign: SignPlacement }) => (
  <group position={[sign.x, 0, sign.z]} rotation={[0, sign.rotation, 0]}>
    <mesh geometry={trailSign} material={furnitureMaterial} castShadow receiveShadow />
    <Text
      position={[0, 1.35, 0.074]}
      font={SIGN_FONT}
      fontSize={0.3}
      color="#4e342e"
      anchorX="center"
      anchorY="middle"
      outlineWidth={0.014}
      outlineColor="#f6e7d2"
    >
      {sign.label}
    </Text>
  </group>
);

// ---------- 나무다리 (개울 도하 지점) ----------
export const Bridge = ({ bridge }: { bridge: BridgePlacement }) => {
  const geometry = useMemo(() => buildBridgeGeometry(bridge), [bridge]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh name="arched-footbridge" position={[bridge.x, 0, bridge.z]} rotation-y={bridge.rotation}
      geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.91} />
    </mesh>
  );
};

// ---------- 석등 (Lantern/Toro - 밤에 빛남) ----------
// 실광원(pointLight) 대신 발광 재질(블룸이 후광 처리) + 바닥 글로우 풀.
// 라이트 수가 전체 셰이더 비용을 곱하고 낮밤 전환 시 재컴파일 히치를
// 만들던 문제(H2)의 해결이자, 동숲식 아늑한 웅덩이 빛 연출.
let glowTexture: THREE.CanvasTexture | null = null;

const getGlowTexture = () => {
  if (glowTexture) return glowTexture;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(255,180,90,0.85)");
  g.addColorStop(0.4, "rgba(255,150,60,0.35)");
  g.addColorStop(1, "rgba(255,140,40,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowTexture = new THREE.CanvasTexture(c);
  return glowTexture;
};

export const Lantern = ({
  position,
  isNight = false,
}: {
  position: [number, number, number];
  isNight?: boolean;
}) => {
  const glow = useMemo(() => getGlowTexture(), []);
  return (
    <group position={position}>
      <mesh geometry={lanternStone} material={furnitureMaterial} castShadow receiveShadow />
      {/* 전등 (빛이 나오는 곳 — 블룸이 후광을 만듦) */}
      <mesh position={[0, 2.2, 0]}>
        <boxGeometry args={[0.47, 0.40, 0.47]} />
        <meshStandardMaterial
          color={isNight ? "#ffdc9b" : "#e7d7ac"}
          emissive={isNight ? "#ff9800" : "#000000"}
          emissiveIntensity={isNight ? 3.2 : 0}
        />
      </mesh>
      {/* 바닥 글로우 풀 (밤 전용) */}
      {isNight && (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]}>
          <circleGeometry args={[3.4, 24]} />
          <meshBasicMaterial
            map={glow}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}
    </group>
  );
};

useGLTF.preload(assets.scenery.tree.url);
