"use client";

import { PetalLanding } from "./PetalLanding";
import { PetalBoat } from "./PetalBoat";
import { VillageResidents } from "./VillageResidents";
import { receiveGreeting } from "@/runtime/residentGreetings";
import type { Greeting } from "@/domain/residents";
import { Environment } from "@/components/world/Environment";
import { Ground } from "@/components/world/Ground";
import { WindChime } from "./WindChime";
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
import { usePlaceStore } from "@/stores/placeStore";
import { lazy, useCallback, Suspense, useRef } from "react";
import { useFrame } from "@react-three/fiber";

import { FerryBoat, VillageQuay } from "./FerryBoat";

const Marsh = lazy(() => import("./FireflyMarsh"));
const Workshop = lazy(() => import("./Workshop"));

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
  const place = usePlaceStore(s => s.placeId);
  const sendMove = useCallback((pose: PlayerPose) => {
    if (place === usePlaceStore.getState().placeId) broadcastMove(pose);
  }, [broadcastMove, place]);
  const ready = () => {
    const current = usePlaceStore.getState();
    if (place !== current.placeId) return;
    if (current.sailing) usePlaceStore.setState({ sailing: false });
    onReady();
  };
  return (
    <>
      <Suspense key={place} fallback={null}>
        {place === "village" ? <>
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
          <WindChime />
          <NoticeBoards isNight={isNight} />
          <FireflyParticles isNight={isNight} />
          <PetalParticles isNight={isNight} />
          <PetalLanding isNight={isNight} />
          <PetalBoat />
          <VillageQuay />
          <FerryBoat place="village" />
          <ButterflyParticles isNight={isNight} />
        </> : place === "marsh" ? <Marsh inputLocked={inputLocked} /> : <Workshop inputLocked={inputLocked} />}

        {nickname !== null && (
          <>
            <Player key={place}
              id={myId}
              nickname={nickname}
              onMove={sendMove}
              inputDisabled={inputLocked}
            />
            <WorldReady onReady={ready} />
          </>
        )}
      </Suspense>

      <Suspense fallback={null}>
        {remotePlayerIds.map((id) => (
          <RemotePlayer key={id} id={id} getPlayerData={getPlayerData} />
        ))}
      </Suspense>
      {place === "village" && nickname !== null && (
        <VillageResidents entryReady={entryReady} broadcastGreeting={broadcastGreeting} />
      )}
    </>
  );
};
