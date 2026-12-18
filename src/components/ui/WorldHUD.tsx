"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { MultiplayerConnectionStatus } from "@/types/multiplayer";
import { VillageGlyph } from "./VillageGlyph";
import { VillageGuide } from "./VillageGuide";
import { SoundToggle } from "@/components/ui/SoundToggle";

interface WorldHUDProps {
  onlineCount: number;
  connectionStatus: MultiplayerConnectionStatus;
  children?: ReactNode;
  offline?: boolean;
  isReconnecting?: boolean;
  onReconnect?: () => void;
  onPanelOpenChange?: (open: boolean) => void;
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
  onPanelOpenChange,
}: WorldHUDProps) => {
  const [panel, setPanel] = useState<"guide" | "settings" | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const settingsTrigger = useRef<HTMLButtonElement>(null);
  const settingsPanelRef = useRef<HTMLElement>(null);
  const guidePanelRef = useRef<HTMLElement>(null);
  const show = useCallback((next: typeof panel) => {
    setPanel(next);
    onPanelOpenChange?.(next !== null);
  }, [onPanelOpenChange]);

  const dismiss = useCallback(() => {
    show(null);
    settingsTrigger.current?.focus({ preventScroll: true });
  }, [show]);

  useEffect(() => {
    if (panel === "guide") {
      guidePanelRef.current?.focus({ preventScroll: true });
    } else if (panel === "settings") {
      settingsPanelRef.current?.focus({ preventScroll: true });
    }
  }, [panel]);

  useEffect(() => {
    if (!panel) return;
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) show(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && !event.isComposing && event.key === "Escape") dismiss();
    };
    window.addEventListener("pointerdown", closeOutside);
    window.addEventListener("focusin", closeOutside);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("focusin", closeOutside);
      window.removeEventListener("keydown", escape);
    };
  }, [panel, show, dismiss]);

  return (
    <div ref={containerRef} className="settings-dock">
      <button
        ref={settingsTrigger}
        type="button"
        onClick={() => show(panel ? null : "settings")}
        aria-label="설정"
        aria-expanded={panel !== null}
        aria-controls={panel === "guide" ? "village-guide" : "village-settings"}
        className="hud-action settings-trigger utility-segment"
      >
        <span
          className={`connection-dot h-1.5 w-1.5 rounded-full ${!offline && connectionStatus === "connected" ? "connection-dot--online" : "connection-dot--offline"}`}
        />
        <VillageGlyph name="settings" />
        <span className="sr-only sm:not-sr-only">설정</span>
      </button>
      {panel === "guide" && (
        <VillageGuide
          panelRef={guidePanelRef}
          onBack={() => show("settings")}
          onClose={dismiss}
        />
      )}
      {panel === "settings" && (
        <section
          ref={settingsPanelRef}
          id="village-settings"
          aria-label="마을 설정"
          tabIndex={-1}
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
          <button
            type="button"
            className="hud-row guide-row-trigger"
            aria-controls="village-guide"
            onClick={() => show("guide")}
          >
            <span className="sound-label">
              <VillageGlyph name="guide" />
              조작법 보기
            </span>
            <span className="hud-row-chevron" aria-hidden="true">
              <VillageGlyph name="chevronRight" />
            </span>
          </button>
        </section>
      )}
    </div>
  );
};
