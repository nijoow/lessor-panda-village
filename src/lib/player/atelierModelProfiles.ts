import stride from "@/constants/playerStride.json";
import { atelierResidentProfile } from "@/domain/player/modelProfile";

const stepLengths = {
  walk: stride.walk.speed * stride.walk.frames / 200,
  run: stride.run.speed * stride.run.frames / 200,
};

function atelier(name: "Repa" | "Remi", hero: string, compact: string) {
  const base = "/models/player/canon-stride-v9.4";
  return {
    hero: atelierResidentProfile(name, `${base}/Atelier${name}.glb?v=${hero}`, stepLengths),
    compact: atelierResidentProfile(name, `${base}/distance/Atelier${name}.glb?v=${compact}`, stepLengths),
  };
}

export const ATELIER_RESIDENT_MODELS = {
  repa: atelier("Repa", "2ae5149c2b38", "e10ef59f1b50"),
  remi: atelier("Remi", "6ce9a45a819c", "488b6b1b5c32"),
};

export type ResidentTier = "hero" | "compact";

// Keep one tier on mobile. Leave a gap between thresholds so small camera
// movements near the boundary don't repeatedly remount a skinned character.
export function residentTier(current: ResidentTier, distanceSquared: number): ResidentTier {
  if (distanceSquared > 38 * 38) return "compact";
  if (distanceSquared < 30 * 30) return "hero";
  return current;
}
