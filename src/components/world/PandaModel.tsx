"use client";

import assets from "@/constants/assets.json";

import { useGraph, ObjectMap, useFrame } from "@react-three/fiber";
import { useGLTF, Billboard } from "@react-three/drei";
import { useMemo, useRef, useEffect, RefObject } from "react";
import * as THREE from "three";
import { SkeletonUtils } from "three-stdlib";
import { useGraphicsStore } from "@/stores/graphicsStore";
import { GRAPHICS_PRESETS } from "@/constants/rendering";
import { ChatBubble } from "./ChatBubble";
import { photoActive, usePhotoStore } from "@/stores/photoStore";
import { VisitorNameplate } from "./VisitorNameplate";
import { PlayerAnimationPlayback } from "@/lib/player/PlayerAnimationPlayback";
import { offsetWaveRoot } from "@/lib/player/offsetWaveRoot";

import {
  ACTIVE_PLAYER_MODEL,
  type PlayerModelProfile,
} from "@/domain/player/modelProfile";
import { PLAYER_ANIM, type PlayerAnimType } from "@/constants/playerAnimations";
import { ResidentRigBody } from "./ResidentRigBody";

/**
 * 판다 모델 공용 훅 (Player / RemotePlayer 공유)
 * base/walking/running GLB를 로드해 복제된 노드와 애니메이션 제어를 제공합니다.
 */
export const usePandaModel = (
  groupRef: RefObject<THREE.Group>,
  remote = false,
  profile: PlayerModelProfile = ACTIVE_PLAYER_MODEL,
) => {
  const loaded = useGLTF(profile.urls);
  const baseScene = loaded[0].scene;
  // 여러 캐릭터가 동일 GLB를 공유하므로 스켈레톤 단위로 복제
  const clone = useMemo(() => SkeletonUtils.clone(baseScene), [baseScene]);
  const { nodes, materials } = useGraph(clone);
  useEffect(
    () => () => {
      clone.traverse((node) => {
        if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
      });
    },
    [clone],
  );

  const allAnimations = useMemo(
    () => loaded.flatMap(({ animations }) => animations.map(clip =>
      profile.waveRootOffset && clip.name === profile.clips[PLAYER_ANIM.WAVE]
        ? offsetWaveRoot(clip, profile.waveRootOffset)
        : clip,
    )),
    [loaded, profile],
  );
  // Own the mixer tick: distant peers keep their pose between bounded updates.
  const playback = useMemo(
    () => new PlayerAnimationPlayback(allAnimations, profile),
    [allAnimations, profile],
  );
  const pendingDelta = useRef(0);
  useEffect(() => {
    const root = groupRef.current;
    if (root) playback.attach(root);
    pendingDelta.current = 0;
    return playback.detach;
  }, [playback, groupRef]);
  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;
    pendingDelta.current += Math.min(delta, 0.1);
    let interval = 0;
    if (remote) {
      if (!group.visible) {
        pendingDelta.current = 0;
        return;
      }
      const distance = state.camera.position.distanceTo(group.position);
      const preset = GRAPHICS_PRESETS[useGraphicsStore.getState().quality];
      interval =
        1 /
        (distance > 50 ? 6 : distance > 30 ? 10 : preset.remoteAnimationFps);
    }
    if (pendingDelta.current < interval) return;
    playback.update(pendingDelta.current);
    pendingDelta.current = 0;
  });

  return {
    nodes, materials, scene: clone, profile,
    playAction: playback.play,
    playResidentAction(name: PlayerAnimType, pace: number, authoredSeconds: number, resume: boolean, standingUp = false) {
      if (playback.playResident(name, pace, authoredSeconds, pendingDelta.current, resume, standingUp)) pendingDelta.current = 0;
    },
    getCurrentAction: playback.getCurrentAction,
    getPlaybackAction: playback.getPlaybackAction,
  };
};

interface LegacyPandaBodyProps {
  nodes: ObjectMap["nodes"];
  materials: ObjectMap["materials"];
  castShadow?: boolean;
  fakeShadow?: boolean;
  lodGeometries?: readonly [THREE.BufferGeometry, THREE.BufferGeometry];
  scale?: number;
}

const LegacyPandaBody = ({
  nodes,
  materials,
  castShadow = false,
  fakeShadow = false,
  lodGeometries,
  scale = assets.player.scale,
}: LegacyPandaBodyProps) => {
  const meshRef = useRef<THREE.SkinnedMesh>(null!);
  const worldPosition = useRef(new THREE.Vector3());
  const currentLod = useRef(0);
  // GLB 그래프는 런타임에만 형상이 확정되므로 단언 대신 instanceof로 검증
  const char1 = nodes[assets.player.meshNode];
  const srcMaterial = materials[assets.player.material];

  // Meshy 원본 재질은 베이스컬러 텍스처 전체를 emissive(1,1,1)로도 쓰고
  // 스페큘러가 2배라 조명을 무시한 자체발광 + 주황 조명 번들거림이 생김.
  // 표준 재질로 정리해 장면 조명·그림자를 정상적으로 따르게 한다.
  const material = useMemo(() => {
    const map =
      srcMaterial instanceof THREE.MeshStandardMaterial
        ? srcMaterial.map
        : null;
    return new THREE.MeshStandardMaterial({
      map,
      roughness: 0.9,
      metalness: 0,
      // Meshy 메시의 열린 표면 안쪽이 비치며 색 조각처럼 보이지 않게 한다.
      side: THREE.FrontSide,
    });
  }, [srcMaterial]);

  useEffect(() => () => material.dispose(), [material]);
  useFrame((state) => {
    if (
      !lodGeometries ||
      !(char1 instanceof THREE.SkinnedMesh) ||
      !meshRef.current
    )
      return;
    meshRef.current.getWorldPosition(worldPosition.current);
    const distance = state.camera.position.distanceTo(worldPosition.current);
    // Separate enter/exit distances prevent geometry chatter while orbiting.
    const previous = currentLod.current;
    const next =
      distance > (previous === 2 ? 47 : 52)
        ? 2
        : distance > (previous >= 1 ? 25 : 30)
          ? 1
          : 0;
    if (next !== previous) {
      meshRef.current.geometry =
        next === 0 ? char1.geometry : lodGeometries[next - 1];
      currentLod.current = next;
    }
  });

  if (!(char1 instanceof THREE.SkinnedMesh)) return null;

  return (
    <group name="Scene">
      <group name="Armature" scale={scale}>
        <primitive object={nodes.Hips} />
        <skinnedMesh
          ref={meshRef}
          name="char1"
          frustumCulled={false}
          geometry={char1.geometry}
          material={material}
          skeleton={char1.skeleton}
          castShadow={castShadow}
          receiveShadow={castShadow}
        />
      </group>
      {/* Armature(scale 0.01) 밖에 두어야 실제 크기로 보임 */}
      {fakeShadow && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <circleGeometry args={[0.35, 32]} />
          <meshBasicMaterial
            color="black"
            transparent
            opacity={0.2}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
};

interface PandaBodyProps {
  nodes: ObjectMap["nodes"];
  materials: ObjectMap["materials"];
  scene?: THREE.Object3D;
  profile?: PlayerModelProfile;
  action?: PlayerAnimType;
  /** 실제 그림자 사용 여부 (로컬 플레이어만 true) */
  castShadow?: boolean;
  /** 부하가 적은 가짜 원형 그림자 (원격 플레이어용) */
  fakeShadow?: boolean;
  lodGeometries?: readonly [THREE.BufferGeometry, THREE.BufferGeometry];
  scale?: number;
}

export const PandaBody = ({
  nodes,
  materials,
  scene,
  profile,
  action = PLAYER_ANIM.IDLE,
  castShadow = false,
  fakeShadow = false,
  lodGeometries,
  scale = assets.player.scale,
}: PandaBodyProps) => {
  if (profile?.renderer === 'scene' && scene) {
    return (
      <group position={profile.centered ? [0, 0, 0] : [0.15 * profile.scale, 0, -0.035 * profile.scale]}>
        <ResidentRigBody
          scene={scene}
          profile={profile}
          action={action}
          castShadow={castShadow}
        />
        {fakeShadow && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
            <circleGeometry args={[0.35, 32]} />
            <meshBasicMaterial
              color='black'
              transparent
              opacity={0.2}
              depthWrite={false}
            />
          </mesh>
        )}
      </group>
    );
  }

  return (
    <LegacyPandaBody
      nodes={nodes}
      materials={materials}
      castShadow={castShadow}
      fakeShadow={fakeShadow}
      lodGeometries={lodGeometries}
      scale={scale}
    />
  );
};

export const PandaNameTag = ({
  id,
  nickname,
}: {
  id: string;
  nickname: string;
}) => {
  const hidden = usePhotoStore(photoActive);
  if (hidden) return null;
  return <Billboard position={[0, 2.95, 0]}>
    <VisitorNameplate id={id} nickname={nickname} />
    <ChatBubble playerId={id} />
  </Billboard>;
};

// Only warm the active visitor rig when the world chunk is requested.
for (const url of ACTIVE_PLAYER_MODEL.urls) useGLTF.preload(url);
