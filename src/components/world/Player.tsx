'use client';

import { useRef } from 'react';
import { Group } from 'three';
import type { PlayerPose } from '@/domain/player';
import { RIVER_GATE } from '@/constants/world/riverWalk';
import { GRAPHICS_PRESETS } from '@/constants/rendering';
import { useGraphicsStore } from '@/stores/graphicsStore';
import { usePlayerController } from '@/hooks/usePlayerController';
import { usePlayerBroadcast } from '@/hooks/usePlayerBroadcast';
import { useFollowPlayer } from '@/hooks/useFollowPlayer';
import { VisitorSatchel } from './VisitorSatchel';
import { usePandaModel, PandaBody, PandaNameTag } from './PandaModel';

interface Props {
  id: string;
  nickname: string;
  onMove?: (pose: PlayerPose) => void;
  inputDisabled?: boolean;
}

export const Player = ({
  id,
  nickname,
  onMove,
  inputDisabled = false,
}: Props) => {
  const group = useRef<Group>(null!);
  const quality = useGraphicsStore((state) => state.quality);
  const model = usePandaModel(group);
  usePlayerController(group, inputDisabled, model);
  usePlayerBroadcast(group, model.getCurrentAction, onMove);
  useFollowPlayer(group, 1.1);
  const shadows = GRAPHICS_PRESETS[quality].shadows;
  return (
    <group ref={group} position={[RIVER_GATE.x, 0, RIVER_GATE.z]} rotation={[0, RIVER_GATE.ry, 0]} dispose={null}>
      <PandaBody
        nodes={model.nodes}
        materials={model.materials}
        scene={model.scene}
        profile={model.profile}
        action={model.getCurrentAction()}
        castShadow={shadows}
        fakeShadow={!shadows}
      />
      <VisitorSatchel scene={model.scene} />
      <PandaNameTag id={id} nickname={nickname} />
    </group>
  );
};
