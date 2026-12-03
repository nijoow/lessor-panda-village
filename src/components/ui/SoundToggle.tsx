"use client";

import { useState } from "react";
import { audio } from "@/lib/audio";
import { VillageGlyph } from "./VillageGlyph";

export const SoundToggle = () => {
  const [muted, setMuted] = useState(() => audio.muted);
  return (
    <button
      type="button"
      onClick={() => setMuted(audio.toggleMute())}
      aria-pressed={!muted}
      className="hud-row"
    >
      <span className="sound-label"><VillageGlyph name={muted ? "soundOff" : "sound"} />마을 소리</span>
      <span className="sound-value">
        {muted ? "꺼짐" : "켜짐"}
      </span>
    </button>
  );
};
