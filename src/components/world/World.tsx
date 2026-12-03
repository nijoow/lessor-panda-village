"use client";

import { PetalBoat } from "./PetalBoat";
import { VillageResidents } from "./VillageResidents";
import { receiveGreeting } from "@/runtime/residentGreetings";
import type { Greeting } from "@/domain/residents";
import { Environment } from "@/components/world/Environment";
import { Ground } from "@/components/world/Ground";
import { House } from "@/components/world/House";
import { NoticeBoards } from "@/components/world/NoticeBoard";
import {
  PetalParticles,
  FireflyParticles,
  ButterflyParticles,
} from "@/components/world/Particles";
import { Player } from "@/components/world/Player";
import { RemotePlayer } from "@/components/world/RemotePlayer";
import type { PlayerPose } from "@/domain/player";
import { PlayerState } from "@/types/multiplayer";
import { HOUSES } from "@/constants/world";
import { Suspense, useRef } from "react";
import { useFrame } from "@react-three/fiber";

// 로컬 캐릭터와 같은 Suspense 안에서 첫 렌더가 끝난 뒤 입장을 완료한다.
const WorldReady = ({ onReady }: { onReady: () => void }) => {
  const frames = useRef(0);
  useFrame(() => {
    if (++frames.current === 2) onReady();
  });
  return null;
};

interface WorldProps {
  onReady: () => void;
  entryReady?: boolean;
  isNight: boolean;
  nickname: string | null;
  /** 채팅 입력 또는 방명록 패널이 열려 있어 플레이어 조작을 막아야 하는 상태 */
  inputLocked: boolean;
  remotePlayerIds: string[];
  getPlayerData: (id: string) => PlayerState | undefined;
  myId: string;
  broadcastMove: (state: PlayerPose) => void;
  broadcastGreeting?: (greeting: Greeting) => void;
}

export const World = ({
  onReady,
  entryReady = true,
  isNight,
  nickname,
  inputLocked,
  remotePlayerIds,
  getPlayerData,
  myId,
  broadcastMove,
  broadcastGreeting = receiveGreeting,
}: WorldProps) => {
  return (
    <>
      <Suspense fallback={null}>
        <Ground disableClick={inputLocked} />
        <Environment isNight={isNight} />
        {HOUSES.map((h, i) => (
          <House
            key={i}
            position={h.position}
            rotation={[0, h.rotation ?? 0, 0]}
            scale={h.scale}
            roof={h.roof}
          />
        ))}
        <NoticeBoards isNight={isNight} />
        <FireflyParticles isNight={isNight} />
        <PetalParticles isNight={isNight} />
        <PetalBoat />
        <ButterflyParticles isNight={isNight} />

        {nickname !== null && (
          <>
            <Player
              id={myId}
              nickname={nickname}
              onMove={broadcastMove}
              inputDisabled={inputLocked}
            />
            <WorldReady onReady={onReady} />
          </>
        )}
      </Suspense>

      <Suspense fallback={null}>
        {remotePlayerIds.map((id) => (
          <RemotePlayer key={id} id={id} getPlayerData={getPlayerData} />
        ))}
      </Suspense>
      {nickname !== null && (
        <VillageResidents entryReady={entryReady} broadcastGreeting={broadcastGreeting} />
      )}
    </>
  );
};
