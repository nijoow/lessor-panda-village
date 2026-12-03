import assets from "@/constants/assets.json";
import { ACTIVE_PLAYER_MODEL } from "@/domain/player/modelProfile";

export const GROUND_TEXTURES = ["/textures/ground/walk-ground.webp?v=painted-trails-3", "/textures/ground/meadow.webp"];

// These files belong to the playable world's Suspense boundary. Residents
// and distant scenery have their own boundaries and can arrive after entry.
export const ENTRY_ASSETS = [
  ...GROUND_TEXTURES,
  assets.scenery.house.url,
  assets.scenery.tree.url,
  assets.broadleaf.url,
  assets.forest.url,
  ...ACTIVE_PLAYER_MODEL.urls,
];
