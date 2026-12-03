import assets from '@/constants/assets.json';
import visitorLods from '@/constants/visitorLods.json';
import locomotion from '@/constants/playerLocomotion.json';
import { PLAYER_ANIM, type PlayerAnimType } from '@/constants/playerAnimations';

export interface PlayerModelProfile {
  id: 'current' | 'classic-visitor' | 'neutral-v2' | 'neutral-v2-motion' | 'neutral-v3-art' | 'neutral-v2-tail-color' | 'repa-quality' | 'remi-source' | 'remi-review';
  timescales?: Partial<Record<PlayerAnimType, number>>;
  renderer: 'legacy' | 'scene';
  urls: string[];
  remoteLods?: { meshName: string; medium: string; far: string };
  clips: Partial<Record<PlayerAnimType, string>>;
  scale: number;
  groundOffset: number;
  sittingOffset: number;
  centered?: boolean;
  speeds?: { walk: number; run: number };
  stepLengths?: { walk: number; run: number };
  airborneClip?: string;
  waveRootOffset?: number;
  transitions?: { sit: string; stand: string };
  /** Walk/run were authored with the same leading foot and normalized phase. */
  phaseMatchedLocomotion?: boolean;
}

export const CURRENT_PLAYER_MODEL: PlayerModelProfile = {
  id: 'current',
  renderer: 'legacy',
  urls: [
    assets.player.urls.base,
    assets.player.urls.idle,
    assets.player.urls.walking,
    assets.player.urls.running,
    assets.player.urls.sitting,
    assets.player.urls.emotes,
  ],
  clips: Object.fromEntries(Object.values(PLAYER_ANIM).map((name) => [name, name])),
  scale: assets.player.scale,
  groundOffset: 0,
  sittingOffset: 0,
};

// Unapproved candidate. Measurements are from the unchanged GLB in its rest pose.
// No legacy clip is retargeted to this 15-bone rig.
export const NEUTRAL_REVIEW_MODEL: PlayerModelProfile = {
  id: 'neutral-v2',
  renderer: 'scene',
  urls: ['/api/local-player-review'],
  clips: { [PLAYER_ANIM.IDLE]: 'RepaSoftIdle' },
  scale: 2.7130698335531633 / 0.8052492141723633,
  groundOffset: 0.4086564779281616 * (2.7130698335531633 / 0.8052492141723633),
  sittingOffset: 0, // Uncalibrated; adjustable in the isolated review scene.
};

// Local-only derivative: native clips, original neutral-v2 remains selectable.
export const MOTION_REVIEW_MODEL: PlayerModelProfile = {
  ...NEUTRAL_REVIEW_MODEL,
  id: 'neutral-v2-motion',
  urls: ['/api/local-player-review?asset=motion'],
  clips: { [PLAYER_ANIM.IDLE]: 'RepaSoftIdle', [PLAYER_ANIM.WALK]: 'RepaWalk', [PLAYER_ANIM.SIT]: 'RepaSit' },
  timescales: { [PLAYER_ANIM.WALK]: 1 },
};

// User feedback refinement; art approval is still pending. Development review only.
export const ART_REVIEW_MODEL: PlayerModelProfile = {
  ...MOTION_REVIEW_MODEL,
  id: 'neutral-v3-art',
  urls: ['/api/local-player-review?asset=art'],
};

// Pre-regeneration model; local tail/body-color-only proposal, preserving its face and body.
export const ORIGINAL_POLISH_REVIEW_MODEL: PlayerModelProfile = {
  ...MOTION_REVIEW_MODEL,
  id: 'neutral-v2-tail-color',
  urls: ['/api/local-player-review?asset=tail-color'],
};

export const resolveModelClip = (profile: PlayerModelProfile, action: PlayerAnimType) => {
  return profile.clips[action] ?? null;
};

// Original Repa derivative with a native 19-bone rig.
export const QUALITY_REVIEW_MODEL: PlayerModelProfile = {
  id: 'repa-quality',
  renderer: 'scene',
  centered: true,
  urls: ['/models/player/repa-quality.glb?v=d0a4774f'],
  scale: 1,
  groundOffset: 0,
  sittingOffset: 0,
  clips: {
    [PLAYER_ANIM.IDLE]: 'RepaIdle',
    [PLAYER_ANIM.WALK]: 'RepaWalk',
    [PLAYER_ANIM.RUN]: 'RepaRun',
    [PLAYER_ANIM.SIT]: 'RepaSit',
    [PLAYER_ANIM.WAVE]: 'RepaWave',
    [PLAYER_ANIM.DANCE]: 'RepaDance',
  },
  timescales: { [PLAYER_ANIM.WALK]: 1, [PLAYER_ANIM.RUN]: 1 },
  speeds: { walk: locomotion.walk.speed, run: locomotion.run.speed },
  stepLengths: {
    walk: locomotion.walk.speed * locomotion.walk.period / 2,
    run: locomotion.run.speed * locomotion.run.period / 2,
  },
  airborneClip: 'RepaJump',
  transitions: { sit: 'RepaSitDown', stand: 'RepaStandUp' },
  phaseMatchedLocomotion: true,
};

export const ACTIVE_PLAYER_MODEL: PlayerModelProfile = {
  ...QUALITY_REVIEW_MODEL,
  id: 'classic-visitor',
  urls: [visitorLods.near],
  remoteLods: { meshName: 'ClassicVisitorBody', medium: visitorLods.medium, far: visitorLods.far },
  // Both soles in this visitor's uncorrected Wave sit 0.036717 units above ground.
  waveRootOffset: -0.036717,
};

export const REMI_SOURCE_MODEL: PlayerModelProfile = {
  id: 'remi-source', renderer: 'scene', centered: true,
  urls: ['/api/local-player-review?asset=remi-source'], clips: {},
  scale: 1, groundOffset: -.03689758, sittingOffset: 0,
};

// Used by the local character review.
export const REMI_REVIEW_MODEL: PlayerModelProfile = {
  ...QUALITY_REVIEW_MODEL, id: 'remi-review',
  urls: ['/api/local-player-review?asset=remi'],
  clips: {
    [PLAYER_ANIM.IDLE]: 'RemiIdle', [PLAYER_ANIM.WALK]: 'RemiWalk',
    [PLAYER_ANIM.RUN]: 'RemiRun', [PLAYER_ANIM.SIT]: 'RemiSit',
    [PLAYER_ANIM.WAVE]: 'RemiWave', [PLAYER_ANIM.DANCE]: 'RemiDance',
  },
  airborneClip: 'RemiJump',
  transitions: { sit: 'RemiSitDown', stand: 'RemiStandUp' },
};

// Position is in world units, outside the model's scale transform.
export const modelBodyOffset = (
  profile: PlayerModelProfile,
  action: PlayerAnimType,
  sittingAdjustment = 0,
) => {
  return profile.groundOffset + (action === PLAYER_ANIM.SIT
    ? profile.sittingOffset + sittingAdjustment : 0);
};
