"use client";

import { useGraph, useFrame } from "@react-three/fiber";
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
 * 방문자와 주민의 GLB에서 개별 스켈레톤을 복제하고 애니메이션을 제어합니다.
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
  const { nodes } = useGraph(clone);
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
    nodes, scene: clone, profile,
    playAction: playback.play,
    playResidentAction(name: PlayerAnimType, pace: number, authoredSeconds: number, resume: boolean, standingUp = false) {
      if (playback.playResident(name, pace, authoredSeconds, pendingDelta.current, resume, standingUp)) pendingDelta.current = 0;
    },
    getCurrentAction: playback.getCurrentAction,
    getPlaybackAction: playback.getPlaybackAction,
  };
};

interface PandaBodyProps {
  scene: THREE.Object3D;
  profile: PlayerModelProfile;
  action: PlayerAnimType;
  castShadow?: boolean;
  fakeShadow?: boolean;
}

export const PandaBody = ({
  scene, profile, action, castShadow = false, fakeShadow = false,
}: PandaBodyProps) => (
  <group>
    <ResidentRigBody scene={scene} profile={profile} action={action} castShadow={castShadow} />
    {fakeShadow && (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <circleGeometry args={[0.35, 32]} />
        <meshBasicMaterial color="black" transparent opacity={0.2} depthWrite={false} />
      </mesh>
    )}
  </group>
);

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
