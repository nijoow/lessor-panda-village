"use client";

import { VillageGlyph } from "./VillageGlyph";
import { motion } from "framer-motion";
import { EMOTES } from "@/constants/playerAnimations";
import { useInteractionStore } from "@/stores/interactionStore";

export const EmoteBar = () => {
  const requestEmote = useInteractionStore((state) => state.requestEmote);
  return (
    <div className="hud-surface hud-quiet emote-dock">
      {EMOTES.map((emote, index) => (
        <motion.button
          key={emote.anim}
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={() => requestEmote(emote.anim)}
          className="emote-action"
          aria-label={`${emote.label} 이모트`}
        >
          <VillageGlyph name={emote.anim} />
          <span>{emote.label}</span>
          <kbd aria-hidden="true" className="mouse-guide">{index + 1}</kbd>
        </motion.button>
      ))}
    </div>
  );
};
