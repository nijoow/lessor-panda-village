"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { motion, useIsPresent, useReducedMotion } from "framer-motion";
import Image from "next/image";
import { VILLAGE_NAME } from "@/constants/villageBrand";
import { createNicknameSuggestions } from "@/domain/nicknameSuggestions";
import { textLength, truncateText } from "@/domain/text";
import { MAX_NICKNAME_LENGTH, parseNickname } from "@/domain/world";

interface Props {
  onJoin: (nickname: string) => Promise<void>;
  initialNickname?: string;
  isSubmitting?: boolean;
  error?: string | null;
  loading?: ReactNode;
  remiEntry?: boolean;
}

export const NicknameOverlay = ({
  onJoin,
  initialNickname = "",
  isSubmitting = false,
  error,
  loading,
  remiEntry = false,
}: Props) => {
  const [draft, setNickname] = useState<string | null>(null);
  const [firstSuggestion, setFirstSuggestion] = useState("");
  const nickname = draft ?? (initialNickname || firstSuggestion);
  const suggestions = useRef<ReturnType<typeof createNicknameSuggestions> | null>(null);
  useEffect(() => {
    if (initialNickname || draft !== null || firstSuggestion) return;
    const frame = requestAnimationFrame(() => {
      if (suggestions.current) return;
      suggestions.current = createNicknameSuggestions();
      setFirstSuggestion(suggestions.current(""));
    });
    return () => cancelAnimationFrame(frame);
  }, [initialNickname, draft, firstSuggestion]);
  const composing = useRef(false);
  const joining = useRef(false);
  const present = useIsPresent();
  const reduceMotion = useReducedMotion();
  const name = parseNickname(nickname);
  const canEnter = !loading && !isSubmitting && name !== null;

  const suggestNickname = () => {
    suggestions.current ??= createNicknameSuggestions();
    setNickname(suggestions.current(nickname));
  };

  const count = <span aria-hidden="true">{textLength(nickname)} / {MAX_NICKNAME_LENGTH}</span>;
  const suggest = (
    <button type="button" className="entry-suggest" aria-label="이름 추천" onClick={suggestNickname} disabled={isSubmitting}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 9a8 8 0 1 0 0 6M20 4v5h-5" />
      </svg>
      <span>{remiEntry ? "이름 추천" : "추천"}</span>
    </button>
  );

  return (
    <motion.div
      inert={!present}
      initial={false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.24 }}
      className="entry-screen"
    >
      {loading || (
        <div className="entry-riverbank">
          <Image
            className="entry-landscape"
            src="/images/village/riverbank.webp"
            alt=""
            width={1536}
            height={1024}
            sizes="100vw"
            preload
          />
          <div className="entry-cast">
            <Image
              className="entry-walkers"
              src="/images/village/walkers.webp"
              alt="레파와 레미"
              width={757}
              height={455}
              sizes="(max-width: 700px) and (orientation: portrait) min(31vw, 160px), (max-width: 1440px) 27vw, 390px"
              loading="eager"
            />
          </div>
          <div className={remiEntry ? "entry-form entry-remi" : "entry-form"}>
            <h1 id="entry-title" className="village-wordmark">
              {remiEntry ? (
                <Image src="/images/village/title-remi.webp" alt={VILLAGE_NAME}
                  width={1194} height={211} loading="eager" unoptimized />
              ) : VILLAGE_NAME}
            </h1>
            <form
              aria-labelledby="entry-title"
              aria-busy={isSubmitting}
              onKeyDown={(event) => {
                if (event.key === "Enter" &&
                    (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) {
                  event.preventDefault();
                }
              }}
              onSubmit={async (event) => {
                event.preventDefault();
                if (!canEnter || name === null || joining.current || composing.current) return;
                joining.current = true;
                try { await onJoin(name); } finally { joining.current = false; }
              }}
            >
              <div className="entry-label-row">
                <label htmlFor="village-nickname">닉네임</label>
                {remiEntry ? suggest : count}
              </div>
              <div className="entry-input-row">
                <input
                  id="village-nickname"
                  type="text"
                  autoComplete="nickname"
                  value={nickname}
                  onCompositionStart={() => { composing.current = true; }}
                  onCompositionEnd={event => {
                    composing.current = false;
                    setNickname(truncateText(event.currentTarget.value, MAX_NICKNAME_LENGTH));
                  }}
                  onChange={event => setNickname(composing.current ? event.target.value : truncateText(event.target.value, MAX_NICKNAME_LENGTH))}
                  maxLength={MAX_NICKNAME_LENGTH * 2}
                  disabled={isSubmitting}
                  aria-describedby={error ? "nickname-limit village-entry-error" : "nickname-limit"}
                />
                <span id="nickname-limit" className="sr-only">최대 {MAX_NICKNAME_LENGTH}자</span>
                {remiEntry ? count : suggest}
              </div>
              {error && <p id="village-entry-error" role="alert">{error}</p>}
              <button type="submit" className="entry-submit" disabled={!canEnter}>
                {isSubmitting ? "들어가는 중…" : "마을 들어가기"}
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12h15m-6-6 6 6-6 6" />
                </svg>
              </button>
            </form>
          </div>
        </div>
      )}
    </motion.div>
  );
};
