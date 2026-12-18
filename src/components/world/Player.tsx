'use client';

import { useRef } from 'react';
import { Group } from 'three';
import type { PlayerPose } from '@/domain/player';
import { usePlaceStore } from "@/stores/placeStore";
import { GRAPHICS_PRESETS } from '@/constants/rendering';
import { useGraphicsStore } from '@/stores/graphicsStore';
import { usePlayerController } from '@/hooks/usePlayerController';
import { usePlayerBroadcast } from '@/hooks/usePlayerBroadcast';
import { useSummitView } from '@/hooks/useSummitView';
import { useFollowPlayer } from '@/hooks/useFollowPlayer';
import { usePetalLandingCamera } from '@/hooks/usePetalLandingCamera';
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
  const arrival = usePlaceStore(s => s.arrival);
  const village = usePlaceStore(s => s.placeId === "village");
  const follow = usePlaceStore(s => s.placeId !== "workshop");
  const model = usePandaModel(group);
  usePlayerController(group, inputDisabled, model);
  usePlayerBroadcast(group, model.getCurrentAction, onMove);
  const frameBoatCourse = usePetalLandingCamera();
  useFollowPlayer(group, 1.1, village ? frameBoatCourse : undefined, follow);
  useSummitView(group, village);
  const shadows = GRAPHICS_PRESETS[quality].shadows;
  return (
    <group ref={group} position={[arrival.x, 0, arrival.z]} rotation={[0, arrival.ry, 0]} dispose={null}>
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
