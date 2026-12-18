"use client";

import { useState } from "react";
import { NicknameOverlay } from "./NicknameOverlay";
import { VillageHeader } from "./VillageHeader";
import { WorldHUD } from "./WorldHUD";
import { GraphicsSettings } from "./GraphicsSettings";
import { InventoryHUD } from "./InventoryHUD";
import { EmoteBar } from "./EmoteBar";

/** UI-only review. Never mounts Auth, Realtime, database writes or the WebGL world. */
export function VillageUIReview() {
  const [entered, setEntered] = useState(false);
  const [nickname, setNickname] = useState("");
  return (
    <main data-place="village" className="relative h-dvh w-full bg-[#c5d5bd]">
      {!entered ? <NicknameOverlay initialNickname={nickname} onJoin={async name => { setNickname(name); setEntered(true); }} /> : <>
        <VillageHeader isNight={false} place="village" />
        <div className="village-tools">
          <InventoryHUD />
          <WorldHUD onlineCount={0} connectionStatus="idle" offline><GraphicsSettings /></WorldHUD>
        </div>
        <EmoteBar />
        <div className="absolute inset-0 grid place-content-center text-center text-[#493127]">
          <p className="text-2xl">{nickname}의 산책 도구</p>
          <p className="mt-2 text-sm">UI 검토 화면 · 실제 마을과 접속하지 않음</p>
          <button type="button" className="glass-card rounded-full mx-auto mt-5 min-h-11 px-4" onClick={() => setEntered(false)}>입장 화면으로</button>
        </div>
      </>}
    </main>
  );
}
