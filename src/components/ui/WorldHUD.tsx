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
  onGuideOpenChange?: (open: boolean) => void;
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
  onGuideOpenChange,
}: WorldHUDProps) => {
  const [panel, setPanel] = useState<"guide" | "settings" | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const settingsTrigger = useRef<HTMLButtonElement>(null);
  const guideTrigger = useRef<HTMLButtonElement>(null);
  const show = useCallback((next: typeof panel) => {
    setPanel(next);
    onGuideOpenChange?.(next === "guide");
  }, [onGuideOpenChange]);

  const dismiss = useCallback(() => {
    const trigger = panel === "guide" ? guideTrigger : settingsTrigger;
    show(null);
    trigger.current?.focus({ preventScroll: true });
  }, [panel, show]);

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
        ref={guideTrigger}
        type="button"
        onClick={() => show(panel === "guide" ? null : "guide")}
        aria-expanded={panel === "guide"}
        aria-controls="village-guide"
        className="hud-surface hud-action settings-trigger guide-trigger"
      >
        <VillageGlyph name="guide" />조작법
      </button>
      {panel === "guide" && <VillageGuide onClose={dismiss} />}
      <button
        ref={settingsTrigger}
        type="button"
        onClick={() => show(panel === "settings" ? null : "settings")}
        aria-expanded={panel === "settings"}
        aria-controls="village-settings"
        className="hud-surface hud-action settings-trigger"
      >
        <span
          className={`connection-dot h-1.5 w-1.5 rounded-full ${!offline && connectionStatus === "connected" ? "bg-[#b6e7bc]" : "bg-[#ffcc83]"}`}
        />
        <VillageGlyph name="settings" />
        <span className="sr-only sm:not-sr-only">설정</span>
      </button>
      {panel === "settings" && (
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
        </section>
      )}
    </div>
  );
};
