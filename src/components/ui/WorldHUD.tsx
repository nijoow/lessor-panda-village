"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { MultiplayerConnectionStatus } from "@/types/multiplayer";
import { VillageGlyph } from "./VillageGlyph";
import { SoundToggle } from "@/components/ui/SoundToggle";

interface WorldHUDProps {
  onlineCount: number;
  connectionStatus: MultiplayerConnectionStatus;
  children?: ReactNode;
  offline?: boolean;
  isReconnecting?: boolean;
  onReconnect?: () => void;
}

const STATUS_LABELS: Record<MultiplayerConnectionStatus, string> = {
  idle: "대기 중",
  connecting: "연결 중",
  connected: "함께 산책 중",
  error: "마을 연결이 끊겼어",
};

export const WorldHUD = ({
  onlineCount,
  connectionStatus,
  children,
  offline = false,
  isReconnecting = false,
  onReconnect,
}: WorldHUDProps) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      )
        setOpen(false);
    };
    window.addEventListener("pointerdown", closeOutside);
    return () => window.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  return (
    <div
      ref={containerRef}
      className="settings-dock"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="village-settings"
        className="hud-surface hud-action settings-trigger"
      >
        <span
          className={`connection-dot h-1.5 w-1.5 rounded-full ${!offline && connectionStatus === "connected" ? "bg-[#b6e7bc]" : "bg-[#ffcc83]"}`}
        />
        <VillageGlyph name="settings" />
        <span className="sr-only sm:not-sr-only">설정</span>
      </button>
      {open && (
        <section
          id="village-settings"
          aria-label="마을 설정"
          className="hud-surface settings-panel"
        >
          <h2 className="text-xl">마을 설정</h2>
          <p role="status" className="settings-status">
            {offline
              ? "혼자 둘러보는 중"
              : `${connectionStatus === "connected" ? `${onlineCount}명 · ` : ""}${STATUS_LABELS[connectionStatus]}`}
          </p>
          {(offline || connectionStatus === "error") && onReconnect && (
            <button
              type="button"
              disabled={isReconnecting}
              onClick={onReconnect}
              className="hud-row mb-2 underline disabled:opacity-50"
            >
              {isReconnecting ? "연결하는 중…" : "마을에 다시 연결"}
            </button>
          )}
          <SoundToggle />
          {children && (
            <div className="mt-1">{children}</div>
          )}
          <p className="controls-guide">
            <span className="mouse-guide">이동 WASD·방향키·바닥 우클릭<br />시점 마우스 드래그 · 달리기 Shift<br />점프 Space · 상호작용 E</span>
            <span className="touch-guide">바닥을 눌러 걷기 · 드래그로 둘러보기</span>
          </p>
        </section>
      )}
    </div>
  );
};
