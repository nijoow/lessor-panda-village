"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useInteractionStore } from "@/stores/interactionStore";
import { useHarvestStore } from "@/stores/harvestStore";
import { useGuestbookStore } from "@/stores/guestbookStore";
import { chooseInteraction } from "@/domain/interaction";

/**
 * 상호작용 가능 오브젝트 근처에서 표시되는 안내 프롬프트.
 * 데스크톱은 E 키 안내, 모바일은 버튼 탭으로 동작합니다 (둘 다 클릭 가능).
 * 우선순위: 앉는 중/벤치 > 방명록 > 대나무 수확.
 */
export const InteractionPrompt = () => {
  const nearbyBenchIndex = useInteractionStore((s) => s.nearbyBenchIndex);
  const isSitting = useInteractionStore((s) => s.isSitting);
  const requestToggleSit = useInteractionStore((s) => s.requestToggleSit);
  const nearbyBambooIndex = useHarvestStore((s) => s.nearbyBambooIndex);
  const requestHarvest = useHarvestStore((s) => s.requestHarvest);
  const nearbyBoardIndex = useGuestbookStore((s) => s.nearbyBoardIndex);
  const isGuestbookOpen = useGuestbookStore((s) => s.isOpen);
  const openGuestbook = useGuestbookStore((s) => s.open);

  const action = chooseInteraction({
    sitting: isSitting,
    bench: nearbyBenchIndex,
    board: nearbyBoardIndex,
    bamboo: nearbyBambooIndex,
  });
  const benchMode = action === "sit" || action === "stand";
  const boardMode = action === "guestbook";
  // 패널이 열려 있는 동안에는 프롬프트를 숨긴다
  const visible = !isGuestbookOpen && action !== null;
  const label = benchMode
    ? isSitting
      ? "일어서기"
      : "벤치에 앉기"
    : boardMode
      ? "방명록 보기"
      : "대나무 모으기";
  const onClick = benchMode
    ? requestToggleSit
    : boardMode
      ? openGuestbook
      : requestHarvest;

  return (
    <div className="absolute inset-x-0 bottom-24 sm:bottom-28 z-40 flex justify-center pointer-events-none">
      <AnimatePresence>
        {visible && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: "spring", damping: 20, stiffness: 200 }}
            onClick={onClick}
            className="hud-surface hud-action pointer-events-auto px-4"
          >
            <span className="mouse-guide hud-key">
              E
            </span>
            <span className="text-sm">
              {label}
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};
