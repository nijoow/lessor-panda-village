import assets from '@/constants/assets.json';
import visitorLods from '@/constants/visitorLods.json';
import locomotion from '@/constants/playerLocomotion.json';
import { PLAYER_ANIM, type PlayerAnimType } from '@/constants/playerAnimations';

export interface PlayerModelProfile {
  id: 'current' | 'classic-visitor' | 'atelier-resident';
  residentWalkPhase?: number;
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

export const resolveModelClip = (profile: PlayerModelProfile, action: PlayerAnimType) => {
  return profile.clips[action] ?? null;
};

// Shared authored animation contract. Visitors and residents supply their own assets.
const AUTHORED_PLAYER_MOTION: Omit<PlayerModelProfile, "id" | "urls"> = {
  renderer: 'scene',
  centered: true,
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
  ...AUTHORED_PLAYER_MOTION,
  id: 'classic-visitor',
  urls: [visitorLods.near],
  remoteLods: { meshName: 'ClassicVisitorBody', medium: visitorLods.medium, far: visitorLods.far },
  // Both soles in this visitor's uncorrected Wave sit 0.036717 units above ground.
  waveRootOffset: -0.036717,
};

export function atelierResidentProfile(
  name: "Repa" | "Remi", url: string, stepLengths: NonNullable<PlayerModelProfile["stepLengths"]>,
): PlayerModelProfile {
  return {
    ...AUTHORED_PLAYER_MOTION,
    id: "atelier-resident",
    urls: [url],
    residentWalkPhase: name === "Repa" ? 0.25 : 0,
    clips: {
      ...Object.fromEntries(Object.entries(AUTHORED_PLAYER_MOTION.clips)
        .map(([action, clip]) => [action, name + clip.slice(4)])),
      stretch: name + "Stretch",
      lookAround: name + "LookAround",
    },
    airborneClip: name + "Jump",
    transitions: { sit: name + "SitDown", stand: name + "StandUp" },
    stepLengths,
  };
}

export const modelBodyOffset = (profile: PlayerModelProfile, action: PlayerAnimType) =>
  profile.groundOffset + (action === PLAYER_ANIM.SIT ? profile.sittingOffset : 0);
