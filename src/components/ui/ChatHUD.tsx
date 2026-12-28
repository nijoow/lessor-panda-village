"use client";

import { VillageGlyph } from "./VillageGlyph";
import { flushSync } from "react-dom";
import { truncateText } from "@/domain/text";

import { MAX_CHAT_LENGTH } from "@/domain/world";

import { useCallback, useEffect, useRef, useState } from "react";
import { getNicknameColor } from "@/utils/color";
import { useChatStore } from "@/stores/chatStore";
import { useGuestbookStore } from "@/stores/guestbookStore";

interface Props {
  onSendMessage: (message: string) => void;
  onFocusChange?: (isFocused: boolean) => void;
  readOnly?: boolean;
  connectionHint?: string;
  aboveLoader?: boolean;
}

export const ChatHUD = ({
  onSendMessage,
  onFocusChange,
  readOnly = false,
  connectionHint = "마을에 연결하는 중이야.",
  aboveLoader = false,
}: Props) => {
  const messages = useChatStore((state) => state.chatLog);
  const [isTyping, setIsTyping] = useState(false);
  const [lastHidden, setLastHidden] = useState<string | null>(null);
  const newest = messages.at(-1)?.messageId;
  useEffect(() => {
    if (!newest) return;
    const timer = setTimeout(() => setLastHidden(newest), 7000);
    return () => clearTimeout(timer);
  }, [newest]);
  const afterHidden = messages.findIndex(message => message.messageId === lastHidden) + 1;
  const visibleMessages = isTyping ? messages : messages.slice(Math.max(0, afterHidden, messages.length - 2));
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);

  const closeChat = useCallback(() => {
    setIsTyping(false);
    onFocusChange?.(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, [onFocusChange]);

  const openChat = useCallback(() => {
    // Mobile keyboards require focus during the tap that opened the form.
    flushSync(() => {
      setIsTyping(true);
      onFocusChange?.(true);
    });
    inputRef.current?.focus({ preventScroll: true });
  }, [onFocusChange]);

  const handleSubmit = () => {
    if (readOnly || composingRef.current || !inputValue.trim()) return;
    onSendMessage(inputValue.trim());
    setInputValue("");
    closeChat();
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        event.keyCode === 229 ||
        useGuestbookStore.getState().isOpen
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest(
          "input, textarea, button, select, [contenteditable='true']",
        )
      )
        return;
      if (event.key === "Enter" && !isTyping) {
        event.preventDefault();
        openChat();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isTyping, openChat]);

  useEffect(() => {
    if (!isTyping) return;
    const handleOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      ) {
        setIsTyping(false);
        onFocusChange?.(false);
      }
    };
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [isTyping, onFocusChange]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, isTyping]);

  return (
    <div
      ref={containerRef}
      className={aboveLoader ? "chat-dock chat-during-load" : "chat-dock"}
      data-open={isTyping}
    >
      <div
        ref={scrollRef}
        role="log"
        aria-label="마을 대화"
        aria-live="polite"
        className="hud-surface chat-history"
      >
        {visibleMessages.map((message) => (
          <p
            key={message.messageId}
            className="chat-line"
          >
            <span className="chat-author">
              <i aria-hidden="true" style={{ backgroundColor: getNicknameColor(message.id) }} />
              {message.nickname}
            </span>
            {message.message}
          </p>
        ))}
      </div>
      {isTyping ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
          onKeyDown={(event) => {
            if (
              event.nativeEvent.isComposing ||
              event.nativeEvent.keyCode === 229 ||
              composingRef.current
            ) {
              if (event.key === "Enter") event.preventDefault();
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              closeChat();
            }
          }}
          className="hud-surface chat-composer"
        >
          <div className="chat-input-row">
            <input
              ref={inputRef}
              aria-label="채팅 메시지"
              type="text"
              value={inputValue}
              onChange={(event) =>
                setInputValue(composingRef.current ? event.target.value : truncateText(event.target.value, MAX_CHAT_LENGTH))
              }
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={(event) => {
                composingRef.current = false;
                setInputValue(truncateText(event.currentTarget.value, MAX_CHAT_LENGTH));
              }}
              placeholder={
                readOnly ? "연결되면 대화할 수 있어" : "인사를 건네봐"
              }
              maxLength={MAX_CHAT_LENGTH * 2}
              readOnly={readOnly}
              className="chat-input"
            />
            <button
              type="submit"
              disabled={readOnly || !inputValue.trim()}
              className="chat-icon chat-send"
              aria-label="전송"
              title="전송"
            >
              <VillageGlyph name="send" />
            </button>
            <button
              type="button"
              onClick={closeChat}
              className="chat-icon chat-close"
              aria-label="닫기"
              title="닫기"
            >
              <VillageGlyph name="close" />
            </button>
          </div>
          {readOnly && (
            <p role="status" className="chat-connection">
              {connectionHint}
            </p>
          )}
        </form>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={openChat}
          aria-label="대화하기"
          className="hud-surface hud-quiet hud-action chat-trigger"
        >
          <VillageGlyph name="chat" /> 대화하기 <kbd className="mouse-guide">Enter</kbd>
        </button>
      )}
    </div>
  );
};
