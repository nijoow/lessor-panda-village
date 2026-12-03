"use client";

import { textLength, truncateText } from "@/domain/text";

import { useId, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { getNicknameColor } from "@/utils/color";
import {
  MAX_NOTE_LENGTH,
  NOTE_COST,
  type GuestbookNote,
} from "@/domain/guestbook";
import { useGuestbookStore } from "@/stores/guestbookStore";
import { useHarvestStore } from "@/stores/harvestStore";

interface Props {
  userId: string | null;
  readOnly?: boolean;
  onRefresh?: () => void;
  onLoadOlder?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  mineOnly?: boolean;
  onMineOnlyChange?: (value: boolean) => void;
  visibleNotes?: GuestbookNote[];
  deleteError?: string | null;
  onSubmit: (body: string) => Promise<boolean>;
  onDelete: (noteId: string) => void;
  isSubmitting: boolean;
  writeError: string | null;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const focusStyle = "guestbook-focus";

const formatWhen = (timestamp: number): string => {
  const elapsed = Date.now() - timestamp;
  if (elapsed < MINUTE) return "방금";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}분 전`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}시간 전`;
  return `${Math.floor(elapsed / DAY)}일 전`;
};

export const GuestbookPanel = ({
  userId,
  onSubmit,
  onDelete,
  isSubmitting,
  writeError,
  readOnly = false,
  onRefresh,
  onLoadOlder,
  hasMore = false,
  isLoadingMore = false,
  mineOnly = false,
  onMineOnlyChange,
  visibleNotes,
  deleteError,
}: Props) => {
  const isOpen = useGuestbookStore((state) => state.isOpen);
  const close = useGuestbookStore((state) => state.close);
  const storedNotes = useGuestbookStore((state) => state.notes);
  const cachedAt = useGuestbookStore((state) => state.cachedAt);
  const notes = visibleNotes ?? storedNotes;
  const canWrite = !readOnly && Boolean(userId);
  const status = useGuestbookStore((state) => state.status);
  const bambooCount = useHarvestStore((state) => state.bambooCount);
  const [draft, setDraft] = useState("");
  const setDialog = useDialogFocus(isOpen, close);
  const titleId = useId();
  const countId = useId();

  const trimmed = draft.trim();
  const canAfford = bambooCount >= NOTE_COST;
  const canSubmit =
    canWrite &&
    textLength(trimmed) > 0 &&
    textLength(trimmed) <= MAX_NOTE_LENGTH &&
    canAfford &&
    !isSubmitting;
  const handleSubmit = async () => {
    if (!canSubmit) return;
    const submittedDraft = draft;
    const ok = await onSubmit(trimmed);
    if (ok) setDraft((current) => (current === submittedDraft ? "" : current));
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 z-[60] flex items-center justify-center bg-black/40 p-3 backdrop-blur-sm sm:p-4"
          onClick={close}
        >
          <motion.div
            ref={setDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-y-auto overscroll-contain hud-surface guestbook-sheet outline-none sm:max-h-[80dvh]"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[#c4c9b4] px-4 py-3 sm:px-5">
              <div className="flex items-baseline gap-2">
                <h2 id={titleId} className="text-lg">
                  마을 방명록
                </h2>
                <span className="text-xs tabular-nums text-[#55654f]">
                  {notes.length}장
                </span>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="방명록 닫기"
                className={`flex h-11 w-11 items-center justify-center rounded-full bg-[#edeedc] transition-colors hover:bg-[#dfe5ce] ${focusStyle}`}
              >
                ✕
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-3 px-4 pt-2 text-xs sm:px-5">
              {canWrite && onMineOnlyChange && (
                <label className="flex min-h-11 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={mineOnly}
                    onChange={(event) => onMineOnlyChange(event.target.checked)}
                    className={`h-4 w-4 accent-[#40634e] ${focusStyle}`}
                  />
                  내 쪽지만
                </label>
              )}
              <button
                type="button"
                onClick={onRefresh}
                className={`ml-auto min-h-11 rounded-lg px-2 underline decoration-[#8b977e] underline-offset-4 disabled:opacity-50 ${focusStyle}`}
                disabled={status === "loading"}
              >
                새로고침
              </button>
            </div>
            {cachedAt !== null && (
              <p className="shrink-0 px-4 pb-2 text-xs leading-relaxed text-[#55654f] sm:px-5">
                {new Date(cachedAt).toLocaleString("ko-KR")}에 확인한 쪽지야.
              </p>
            )}
            {status === "error" && (
              <p
                role="status"
                className="shrink-0 px-4 pb-2 text-xs leading-relaxed text-[#90462f] sm:px-5"
              >
                최신 쪽지를 불러오지 못했어.{" "}
                <button
                  type="button"
                  onClick={onRefresh}
                  className={`min-h-11 rounded px-1 underline ${focusStyle}`}
                >
                  다시 시도
                </button>
              </p>
            )}
            {deleteError && (
              <p
                role="alert"
                className="shrink-0 px-4 pb-2 text-xs leading-relaxed text-[#90462f] sm:px-5"
              >
                {deleteError}
              </p>
            )}

            <div className="flex min-h-24 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">
              {status === "loading" && notes.length === 0 && (
                <p className="py-6 text-center text-sm text-[#55654f]">
                  쪽지를 불러오는 중…
                </p>
              )}
              {status === "ready" && notes.length === 0 && (
                <p className="py-6 text-center text-sm leading-relaxed text-[#55654f]">
                  {mineOnly
                    ? "아직 남긴 쪽지가 없어."
                    : "아직 아무도 쪽지를 걸지 않았어."}
                  <br />
                  {canWrite
                    ? "마을에 흔적을 남겨봐."
                    : "연결되면 새 쪽지를 확인할 수 있어."}
                </p>
              )}
              {notes.map((note) => (
                <article
                  key={note.id}
                  className="shrink-0 rounded-md border border-[#d7d6bf] bg-[#fffdf4] px-4 py-3 shadow-sm"
                >
                  <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 flex-none rounded-full"
                      style={{
                        backgroundColor: getNicknameColor(note.colorKey),
                      }}
                    />
                    <span className="text-xs font-medium">{note.nickname}</span>
                    <span className="text-[11px] text-[#55654f]">
                      {formatWhen(note.createdAt)}
                    </span>
                    {canWrite && note.authorId === userId && (
                      <button
                        type="button"
                        onClick={() => onDelete(note.id)}
                        aria-label={`${note.nickname}의 쪽지 지우기`}
                        className={`-my-2 ml-auto min-h-11 rounded-lg px-2 text-xs text-[#55654f] hover:text-[#284637] ${focusStyle}`}
                      >
                        지우기
                      </button>
                    )}
                  </div>
                  <p className="break-words text-sm font-normal leading-relaxed">
                    {note.body}
                  </p>
                </article>
              ))}
              {hasMore && (
                <button
                  type="button"
                  onClick={onLoadOlder}
                  disabled={isLoadingMore}
                  className={`min-h-11 shrink-0 rounded-lg py-3 text-sm underline disabled:opacity-50 ${focusStyle}`}
                >
                  {isLoadingMore ? "불러오는 중…" : "이전 쪽지 더 보기"}
                </button>
              )}
            </div>

            {canWrite ? (
              <div className="flex shrink-0 flex-col gap-2 border-t border-[#c4c9b4] px-4 py-3 sm:px-5">
                <textarea
                  value={draft}
                  onChange={(event) =>
                    setDraft(truncateText(event.target.value, MAX_NOTE_LENGTH))
                  }
                  disabled={isSubmitting}
                  aria-label="마을에 남길 쪽지"
                  aria-describedby={countId}
                  placeholder="이 마을에 남기고 싶은 말을 적어봐"
                  rows={2}
                  maxLength={MAX_NOTE_LENGTH * 2}
                  className={`w-full resize-none rounded-md border border-[#89977b] bg-[#fffdf4] px-4 py-3 text-base font-normal leading-relaxed text-[#284637] placeholder:text-[#596851] disabled:opacity-60 sm:text-sm ${focusStyle}`}
                />
                {writeError && (
                  <p
                    role="alert"
                    className="text-xs leading-relaxed text-[#90462f]"
                  >
                    {writeError}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    id={countId}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                  >
                    <span className="tabular-nums text-[#55654f]">
                      {textLength(trimmed)}/{MAX_NOTE_LENGTH}
                    </span>
                    <span
                      className={
                        canAfford ? "text-[#55654f]" : "text-[#90462f]"
                      }
                    >
                      대나무 {NOTE_COST}개 필요 · 보유 {bambooCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!canSubmit}
                    className={`min-h-11 flex-none rounded-md bg-[#31523f] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#3c6049] disabled:cursor-not-allowed disabled:opacity-50 ${focusStyle}`}
                  >
                    {isSubmitting ? "거는 중…" : "쪽지 걸기"}
                  </button>
                </div>
                {!canAfford && (
                  <p className="text-xs leading-relaxed text-[#55654f]">
                    대나무 숲에서 죽순을 모아오면 쪽지를 더 걸 수 있어.
                  </p>
                )}
              </div>
            ) : (
              <p className="shrink-0 border-t border-[#c4c9b4] px-4 py-3 text-xs leading-relaxed text-[#55654f] sm:px-5">
                지금은 쪽지를 읽을 수 있어. 온라인으로 연결되면 흔적을 남길 수
                있어.
              </p>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
