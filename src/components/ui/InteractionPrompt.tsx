"use client";

import { usePlaceStore } from "@/stores/placeStore";
import { PASSAGES } from "@/constants/world/places";
import { WORKSHOP_PROPS } from "@/constants/world/workshop";
import { motion, AnimatePresence } from "framer-motion";
import { useInteractionStore } from "@/stores/interactionStore";
import { useHarvestStore } from "@/stores/harvestStore";
import { useGuestbookStore } from "@/stores/guestbookStore";
import { usePetalBoatStore } from "@/stores/petalBoatStore";
import { BENCHES } from "@/constants/world";
import { RIVER_BENCH } from "@/constants/world/riverWalk";
import { usePhotoStore } from "@/stores/photoStore";
import { useWindChimeStore } from "@/stores/windChimeStore";
import { chooseInteraction } from "@/domain/interaction";
import { PetalBoatPrompt } from "./PetalBoatPrompt";

const placeActions = { ...PASSAGES, ...WORKSHOP_PROPS };

const ACTION_LABEL = {
  stand: "일어서기",
  sit: "벤치에 앉기",
  guestbook: "방명록 보기",
  chime: "처마 바람종",
  harvest: "대나무 모으기",
} as const;

export const InteractionPrompt = ({ inputLocked }: { inputLocked: boolean }) => {
  const bench = useInteractionStore(s => s.nearbyBenchIndex);
  const sitting = useInteractionStore(s => s.isSitting);
  const bamboo = useHarvestStore(s => s.nearbyBambooIndex);
  const board = useGuestbookStore(s => s.nearbyBoardIndex);
  const chime = useWindChimeStore(s => s.nearby);
  const boat = usePetalBoatStore(s => s.launchPosition !== null);
  const { nearby, inspected, interact } = usePlaceStore();
  const action = chooseInteraction({ sitting, bench, board, bamboo, boat, chime, place: !!nearby });

  if (inputLocked) return null;

  function activate() {
    switch (action) {
      case "chime": useWindChimeStore.getState().open(); break;
      case "place": interact(); break;
      case "boat": useInteractionStore.getState().requestBoat(); break;
      case "stand":
      case "sit": useInteractionStore.getState().requestToggleSit(); break;
      case "guestbook": useGuestbookStore.getState().open(); break;
      case "harvest": useHarvestStore.getState().requestHarvest(); break;
    }
  }

  return (
    <div className="absolute inset-x-0 bottom-24 sm:bottom-28 z-40 flex flex-col items-center gap-2 pointer-events-none">
      {inspected && (
        <p role="status" className="paper-note inspection-note max-w-72">
          <span className="paper-note-eyebrow">발견한 쪽지</span>
          <span className="paper-note-body">{WORKSHOP_PROPS[inspected].text}</span>
        </p>
      )}
      {action === "boat" && <PetalBoatPrompt onLaunch={activate} />}
      <AnimatePresence>
        {action && action !== "boat" && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: "spring", damping: 20, stiffness: 200 }}
            onClick={activate}
            className="hud-cta hud-action pointer-events-auto min-h-[44px] px-4"
          >
            <span className="mouse-guide hud-key">E</span>
            <span className="text-sm">{action === "place" && nearby ? placeActions[nearby].label : action !== "place" && ACTION_LABEL[action]}</span>
          </motion.button>
        )}
      </AnimatePresence>
      {bench !== null && BENCHES[bench] === RIVER_BENCH && (
        <button type="button" onClick={() => usePhotoStore.getState().select("bench")}
          className="hud-cta hud-action pointer-events-auto min-h-11 px-4">
          사진 찍기
        </button>
      )}
    </div>
  );
};
