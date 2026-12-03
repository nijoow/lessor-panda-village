import { QUALITY_REVIEW_MODEL, REMI_REVIEW_MODEL, type PlayerModelProfile } from "@/domain/player/modelProfile";

export const LOOPS_REPA_MODEL: PlayerModelProfile = {
  ...QUALITY_REVIEW_MODEL, urls: ["/api/local-player-review?asset=loops-repa"],
};
export const LOOPS_REMI_MODEL: PlayerModelProfile = {
  ...REMI_REVIEW_MODEL, urls: ["/api/local-player-review?asset=loops-remi"],
};
