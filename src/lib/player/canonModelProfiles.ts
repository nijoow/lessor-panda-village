import stride from "@/constants/playerStride.json";
import {
  QUALITY_REVIEW_MODEL,
  REMI_REVIEW_MODEL,
  type PlayerModelProfile,
} from "@/domain/player/modelProfile";

// Shared playback contracts only. Both URLs contain independently built skins,
// inverse bind matrices, texture atlases and complete sets of character clips.
export const CANON_REPA_MODEL: PlayerModelProfile = {
  ...QUALITY_REVIEW_MODEL,
  urls: ["/models/player/canon-studio-v1/Repa.glb"],
};
export const CANON_REMI_MODEL: PlayerModelProfile = {
  ...REMI_REVIEW_MODEL,
  urls: ["/models/player/canon-studio-v1/Remi.glb"],
};

export const PORTRAIT_REPA_MODEL: PlayerModelProfile = {
  ...CANON_REPA_MODEL, urls: ["/models/player/canon-portrait-v2/Repa.glb"],
};
export const PORTRAIT_REMI_MODEL: PlayerModelProfile = {
  ...CANON_REMI_MODEL, urls: ["/models/player/canon-portrait-v2/Remi.glb"],
};

export const CONTOUR_REPA_MODEL: PlayerModelProfile = {
  ...PORTRAIT_REPA_MODEL, urls: ["/models/player/canon-contour-v3/Repa.glb"],
};
export const CONTOUR_REMI_MODEL: PlayerModelProfile = {
  ...PORTRAIT_REMI_MODEL, urls: ["/models/player/canon-contour-v3/Remi.glb"],
};

export const ROUND_REPA_MODEL: PlayerModelProfile = {
  ...PORTRAIT_REPA_MODEL, urls: ["/models/player/canon-round-v4/Repa.glb"],
};
export const ROUND_REMI_MODEL: PlayerModelProfile = {
  ...PORTRAIT_REMI_MODEL, urls: ["/models/player/canon-round-v4/Remi.glb"],
};

export const STUDIO_REPA_MODEL: PlayerModelProfile = {
  ...ROUND_REPA_MODEL, urls: ["/models/player/canon-studio-v5/Repa.glb"],
};
export const STUDIO_REMI_MODEL: PlayerModelProfile = {
  ...ROUND_REMI_MODEL, urls: ["/models/player/canon-studio-v5/Remi.glb"],
};

export const TURNTABLE_REPA_MODEL: PlayerModelProfile = {
  ...STUDIO_REPA_MODEL, urls: ["/models/player/canon-turntable-v6/Repa.glb?v=eabd01368d"],
};
export const TURNTABLE_REMI_MODEL: PlayerModelProfile = {
  ...STUDIO_REMI_MODEL, urls: ["/models/player/canon-turntable-v6/Remi.glb?v=d29aa36491"],
};

export const GESTURE_REPA_MODEL: PlayerModelProfile = {
  ...TURNTABLE_REPA_MODEL, urls: ["/models/player/canon-gesture-v7/Repa.glb?v=1b34fe9dfb"],
};
export const GESTURE_REMI_MODEL: PlayerModelProfile = {
  ...TURNTABLE_REMI_MODEL, urls: ["/models/player/canon-gesture-v7/Remi.glb?v=fe8add1cff"],
};

export const POLISH_REPA_MODEL: PlayerModelProfile = {
  ...GESTURE_REPA_MODEL,
  urls: ['/models/player/canon-polish-v8/Repa.glb?v=8d575b0c19'],
};
export const POLISH_REMI_MODEL: PlayerModelProfile = {
  ...GESTURE_REMI_MODEL,
  urls: ['/models/player/canon-polish-v8/Remi.glb?v=2c252c02e9'],
};

const strideLengths = {
  walk: stride.walk.speed * stride.walk.frames / 200,
  run: stride.run.speed * stride.run.frames / 200,
};
export const STRIDE_REPA_MODEL: PlayerModelProfile = {
  ...POLISH_REPA_MODEL, urls: ["/models/player/canon-stride-v9/Repa.glb?v=4b4e7b961e"], stepLengths: strideLengths,
};
export const STRIDE_REMI_MODEL: PlayerModelProfile = {
  ...POLISH_REMI_MODEL, urls: ["/models/player/canon-stride-v9/Remi.glb?v=c979babd71"], stepLengths: strideLengths,
};

export const SHOULDER_REPA_MODEL: PlayerModelProfile = {
  ...STRIDE_REPA_MODEL, urls: ["/models/player/canon-stride-v9.1/Repa.glb?v=15c921349a"],
};
export const SHOULDER_REMI_MODEL: PlayerModelProfile = {
  ...STRIDE_REMI_MODEL, urls: ["/models/player/canon-stride-v9.1/Remi.glb?v=fe3c1c8263"],
};

export const STRIDE_V92_REPA_MODEL: PlayerModelProfile = {
  ...SHOULDER_REPA_MODEL,
  urls: ['/models/player/canon-stride-v9.2/Repa.glb?v=197702e639'],
};
export const STRIDE_V92_REMI_MODEL: PlayerModelProfile = {
  ...SHOULDER_REMI_MODEL,
  urls: ['/models/player/canon-stride-v9.2/Remi.glb?v=2be761921e'],
};
