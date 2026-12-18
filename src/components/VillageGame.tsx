"use client";

import { KeyboardControls } from "@react-three/drei";
import { AnimatePresence } from "framer-motion";
import { useCallback, useState, useEffect } from "react";
import dynamic from "next/dynamic";

import { PLAYER_KEYBOARD_MAP } from "@/constants/playerControls";
import { PhotoControls } from "@/components/ui/PhotoControls";
import { usePhotoStore } from "@/stores/photoStore";
import { NicknameOverlay } from "@/components/ui/NicknameOverlay";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { useVillageEntryProgress } from "@/hooks/useVillageEntryProgress";
import { useZoneStore } from "@/stores/zoneStore";
import { VillageHeader } from "@/components/ui/VillageHeader";
import { useVillageSession } from "@/hooks/useVillageSession";
import { useGuestbook } from "@/hooks/useGuestbook";
import { useDayNightCycle } from "@/hooks/useDayNightCycle";
import { useViewportHeight } from "@/hooks/useViewportHeight";
import { useVillageInputHints } from "@/hooks/useVillageInputHints";
import { useGuestbookStore } from "@/stores/guestbookStore";
import { GUESTBOOK_PLACE_ID } from "@/domain/world";
import { usePlaceStore } from "@/stores/placeStore";
import { WindChimePanel } from "@/components/ui/WindChimePanel";
import { useWindChimeStore } from "@/stores/windChimeStore";
import { audio } from "@/lib/audio";
import { WorldErrorBoundary } from "@/components/ui/WorldFallback";
import { GraphicsSettings } from "@/components/ui/GraphicsSettings";

// 3D 장면과 HUD는 클라이언트에서 불러온다.
const Scene = dynamic(
  () => import("@/components/Scene").then((mod) => mod.Scene),
  {
    ssr: false,
  },
);

const World = dynamic(
  () => import("@/components/world/World").then((mod) => mod.World),
  {
    ssr: false,
  },
);

const ChatHUD = dynamic(
  () => import("@/components/ui/ChatHUD").then((mod) => mod.ChatHUD),
  {
    ssr: false,
  },
);

const InteractionPrompt = dynamic(
  () =>
    import("@/components/ui/InteractionPrompt").then(
      (mod) => mod.InteractionPrompt,
    ),
  { ssr: false },
);

const EmoteBar = dynamic(
  () => import("@/components/ui/EmoteBar").then((mod) => mod.EmoteBar),
  { ssr: false },
);

const ZoneBanner = dynamic(
  () => import("@/components/ui/ZoneBanner").then((mod) => mod.ZoneBanner),
  { ssr: false },
);

const Minimap = dynamic(
  () => import("@/components/ui/Minimap").then((mod) => mod.Minimap),
  { ssr: false },
);

const InventoryHUD = dynamic(
  () => import("@/components/ui/InventoryHUD").then((mod) => mod.InventoryHUD),
  { ssr: false },
);

const WorldHUD = dynamic(
  () => import("@/components/ui/WorldHUD").then((mod) => mod.WorldHUD),
  { ssr: false },
);

const GuestbookPanel = dynamic(
  () =>
    import("@/components/ui/GuestbookPanel").then((mod) => mod.GuestbookPanel),
  { ssr: false },
);

export default function VillageGame({ remiEntry = false }: { remiEntry?: boolean } = {}) {
  const isNight = useDayNightCycle();

  useViewportHeight();
  useEffect(() => { useZoneStore.setState(useZoneStore.getInitialState()); }, []);

  return (
    <KeyboardControls map={PLAYER_KEYBOARD_MAP}>
      <HomeContent remiEntry={remiEntry} isNight={isNight} />
    </KeyboardControls>
  );
}

interface HomeContentProps {
  remiEntry: boolean;
  isNight: boolean;
}

const HomeContent = ({ isNight, remiEntry }: HomeContentProps) => {
  const place = usePlaceStore(s => s.placeId);
  const sailing = usePlaceStore(s => s.sailing);
  const photoView = usePhotoStore(s => s.view);
  useEffect(() => () => usePhotoStore.getState().select(null), []);
  const [isChatFocused, setIsChatFocused] = useState(false);
  const [isAssetsReady, setIsAssetsReady] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const [entryComplete, setEntryComplete] = useState(false);
  const [hudPanelOpen, setHudPanelOpen] = useState(false);
  const progress = useVillageEntryProgress(canvasReady, isAssetsReady);
  const [sceneUnavailable, setSceneUnavailable] = useState(false);
  const {
    worldSession,
    savedNickname,
    isEntering,
    entryError,
    enterWorld,
    reconnectWorld,
    capabilities,
    remotePlayerIds,
    connectionStatus,
    guestbookRevision,
    getPlayerData,
    broadcastMove,
    broadcastGreeting,
    broadcastChat,
    broadcastGuestbook,
  } = useVillageSession();
  useVillageInputHints(worldSession !== null);

  const { authenticated, canWriteNotes, canChat } = capabilities;
  const handleContextLost = useCallback((lost: boolean) => {
    if (lost) usePhotoStore.getState().select(null);
    setSceneUnavailable(lost);
  }, []);
  const handleCanvasReady = useCallback(() => setCanvasReady(true), []);
  const finishEntry = useCallback(() => setEntryComplete(true), []);
  const handleWorldReady = useCallback(() => setIsAssetsReady(true), []);

  const evening = place === "marsh" || isNight;

  // 낮밤 전환 시 앰비언스(새소리↔풀벌레) 크로스페이드
  useEffect(() => {
    audio.setNight(evening);
  }, [evening]);
  useEffect(() => () => audio.dispose(), []);

  const {
    submit: submitNote,
    remove: removeNote,
    isSubmitting: isWritingNote,
    writeError: noteError,
    refresh,
    loadOlder,
    hasMore,
    isLoadingMore,
    mineOnly,
    setMineOnly,
    visibleNotes,
    deleteError,
  } = useGuestbook(
    GUESTBOOK_PLACE_ID,
    authenticated ? (worldSession?.userId ?? null) : null,
    guestbookRevision,
    broadcastGuestbook,
    { readOnly: !canWriteNotes },
  );

  const isGuestbookOpen = useGuestbookStore((state) => state.isOpen);
  const chimeOpen = useWindChimeStore(s => s.isOpen);
  const inputLocked = photoView !== null ||
    !entryComplete || isChatFocused || isGuestbookOpen || hudPanelOpen || chimeOpen || sceneUnavailable;

  return (
    <main data-place={place} className="w-full h-full relative overflow-hidden bg-[#b9c28d]">
      <AnimatePresence>
        {!entryComplete && !sceneUnavailable && (
          <NicknameOverlay
            remiEntry={remiEntry}
            loading={worldSession && <LoadingScreen progress={progress} onComplete={finishEntry} />}
            initialNickname={savedNickname}
            isSubmitting={isEntering}
            error={entryError}
            onJoin={async (name) => {
              // 사용자 제스처 컨텍스트 안에서 오디오 시작 (자동재생 정책)
              try {
                audio.init();
                audio.setNight(evening);
              } catch {
                /* 소리 실패와 입장은 별개다. */
              }
              await enterWorld(name);
            }}
          />
        )}
      </AnimatePresence>

      {photoView === null && worldSession !== null && (canChat || entryComplete || sceneUnavailable) && (
        <ChatHUD
          onSendMessage={broadcastChat}
          onFocusChange={setIsChatFocused}
          readOnly={!canChat}
          aboveLoader={canChat && !entryComplete && !sceneUnavailable}
          connectionHint={isEntering || connectionStatus === "connecting" ? "마을에 연결하는 중이야." : "지금은 오프라인이야. 설정에서 연결 상태를 확인해."}
        />
      )}
      {photoView === null && worldSession !== null && (
        <div hidden={!entryComplete && !sceneUnavailable}>
          <InteractionPrompt inputLocked={inputLocked} />
          <WindChimePanel authenticated={authenticated} />
          <EmoteBar />
          {sailing && <div role="status" className="zone-toast"><span className="zone-toast-label">
            {place === "marsh" ? "습지로 노를 젓는 중…" : "마을로 노를 젓는 중…"}
          </span></div>}
          {!sailing && <ZoneBanner />}
          {place === "village" && <Minimap />}
          <GuestbookPanel
            userId={authenticated ? worldSession.userId : null}
            readOnly={!canWriteNotes}
            onRefresh={refresh}
            onLoadOlder={loadOlder}
            hasMore={hasMore}
            isLoadingMore={isLoadingMore}
            mineOnly={mineOnly}
            onMineOnlyChange={setMineOnly}
            visibleNotes={visibleNotes}
            deleteError={deleteError}
            onSubmit={submitNote}
            onDelete={removeNote}
            isSubmitting={isWritingNote}
            writeError={noteError}
          />
          <div className="village-tools">
            <InventoryHUD />
            <WorldHUD
              onPanelOpenChange={setHudPanelOpen}
              onlineCount={
                connectionStatus === "connected" ? remotePlayerIds.length + 1 : 0
              }
              connectionStatus={connectionStatus}
              offline={!authenticated}
              isReconnecting={isEntering || connectionStatus === "connecting"}
              onReconnect={reconnectWorld}
            >
              <GraphicsSettings />
            </WorldHUD>
          </div>
          <VillageHeader isNight={evening} place={place} />
        </div>
      )}

      {photoView !== null && !sceneUnavailable && <PhotoControls view={photoView} />}

      {sceneUnavailable && (
        <div role="status" className="absolute inset-x-0 top-1/3 z-[60] mx-auto w-fit max-w-[90%] rounded-2xl bg-[#fdfaf6] px-5 py-3 text-center text-sm text-[#493b32] shadow-md">
          그래픽 화면을 복구하는 중이야.
          <button type="button" onClick={() => window.location.reload()} className="ml-3 min-h-11 underline">
            다시 열기
          </button>
        </div>
      )}
      {worldSession !== null && <WorldErrorBoundary>
        <Scene
          place={place}
          isNight={evening}
          contextLost={sceneUnavailable}
          onContextLostChange={handleContextLost}
          onCanvasReady={handleCanvasReady}
        >
          <World
            onReady={handleWorldReady}
            entryReady={isAssetsReady}
            isNight={isNight}
            nickname={worldSession?.nickname ?? null}
            inputLocked={inputLocked}
            remotePlayerIds={remotePlayerIds}
            getPlayerData={getPlayerData}
            broadcastMove={broadcastMove}
            broadcastGreeting={broadcastGreeting}
            myId={worldSession?.userId ?? ""}
          />
        </Scene>
      </WorldErrorBoundary>}
    </main>
  );
};
