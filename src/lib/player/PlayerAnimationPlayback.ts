import { AnimationMixer, LoopOnce, LoopRepeat } from 'three';
import type { AnimationAction, AnimationClip, Object3D } from 'three';
import {
  PLAYER_ANIM,
  PLAYER_ANIM_TIMESCALE,
  type PlayerAnimType,
} from '@/constants/playerAnimations';
import {
  resolveModelClip,
  type PlayerModelProfile,
} from '@/domain/player/modelProfile';

/** Owns mutable Three.js actions and their lifetime, independently of React. */
export class PlayerAnimationPlayback {
  private mixer: AnimationMixer | null = null;
  private requested: PlayerAnimType | 'airborne' | null = null;
  private current: PlayerAnimType | null = null;
  private playing: AnimationAction | null = null;
  private transitionTarget: AnimationAction | null = null;
  private readonly blendWeights = new Map<AnimationAction, number>();
  private fadeTime = 0;
  private fadeDuration = 0;
  private readonly sitDownDuration: number;

  constructor(
    private readonly clips: readonly AnimationClip[],
    private readonly profile: PlayerModelProfile,
  ) {
    this.sitDownDuration = clips.find(clip => clip.name === profile.transitions?.sit)?.duration ?? 0;
  }

  attach(root: Object3D) {
    this.detach();
    this.mixer = new AnimationMixer(root);
    this.mixer.addEventListener('finished', this.finishTransition);
  }

  detach = () => {
    if (this.mixer) {
      this.mixer.removeEventListener('finished', this.finishTransition);
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixer.getRoot());
    }
    this.blendWeights.clear();
    this.mixer = null;
    this.requested = null;
    this.current = null;
    this.playing = null;
    this.transitionTarget = null;
  };

  // Retarget the whole pose, including any partially faded actions. Restarting
  // two independent Three fades here can briefly restore the bind pose.
  private blendTo(action: AnimationAction, duration: number) {
    const blend = this.playing !== null && duration > 0;
    this.fadeTime = 0;
    this.fadeDuration = blend ? duration : 0;
    for (const previous of this.blendWeights.keys()) {
      if (blend) this.blendWeights.set(previous, previous.getEffectiveWeight());
      else previous.stop();
    }
    if (!blend) this.blendWeights.clear();
    const from = this.blendWeights.get(action) ?? 0;
    this.blendWeights.set(action, from);
    action.reset().setEffectiveWeight(blend ? from : 1).play();
    this.playing = action;
  }

  private finishTransition = ({ action }: { action: AnimationAction }) => {
    if (action !== this.playing || !this.transitionTarget) return;
    const next = this.transitionTarget;
    this.transitionTarget = null;
    this.blendTo(next, 0.12);
  };

  play = (
    name: PlayerAnimType,
    fade = 0.2,
    timeScaleFactor = 1,
    airborne = false,
  ) => {
    const mixer = this.mixer;
    const key = airborne && this.profile.airborneClip ? 'airborne' : name;
    if (!mixer) return;
    const timeScale = (this.profile.timescales?.[name] ?? PLAYER_ANIM_TIMESCALE[name] ?? 1)
      * (Number.isFinite(timeScaleFactor) ? Math.max(0, timeScaleFactor) : 1);
    if (this.requested === key) {
      // A speed change must not restart the step, but must still change its pace.
      if (!this.transitionTarget) this.playing?.setEffectiveTimeScale(timeScale);
      return;
    }
    const locomotion = (action: PlayerAnimType | 'airborne' | null) =>
      action === PLAYER_ANIM.WALK || action === PLAYER_ANIM.RUN;
    const changingPace = this.profile.phaseMatchedLocomotion && locomotion(this.requested) && locomotion(key);
    const clipName = key === 'airborne'
      ? this.profile.airborneClip
      : resolveModelClip(this.profile, name);
    const clip = this.clips.find((candidate) => candidate.name === clipName);
    this.requested = key;
    this.transitionTarget = null;
    if (!clip) {
      // Unsupported motion must stop idle instead of claiming to walk or sit.
      mixer.stopAllAction();
      this.blendWeights.clear();
      this.current = null;
      this.playing = null;
      return;
    }

    // clipAction already caches by clip and root; no second action cache is needed.
    const next = mixer.clipAction(clip);
    let transitionName: string | undefined;
    if (key !== 'airborne') {
      if (name === PLAYER_ANIM.SIT && this.current !== PLAYER_ANIM.SIT)
        transitionName = this.profile.transitions?.sit;
      else if (name === PLAYER_ANIM.IDLE && this.current === PLAYER_ANIM.SIT)
        transitionName = this.profile.transitions?.stand;
    }
    const transition = this.clips.find((candidate) => candidate.name === transitionName);
    next.setEffectiveTimeScale(timeScale);
    next.clampWhenFinished = key === 'airborne';
    next.setLoop(key === 'airborne' ? LoopOnce : LoopRepeat, Infinity);
    if (transition) {
      const enter = mixer.clipAction(transition);
      enter.clampWhenFinished = true;
      enter.setLoop(LoopOnce, 1);
      this.blendTo(enter, 0.12);
      this.transitionTarget = next;
    } else {
      // Preserve a still-visible clip on a quick reversal. A fresh pace
      // change starts on the same foot even though the cycles differ in length.
      const phase = changingPace && this.playing
        ? (this.playing.time / this.playing.getClip().duration) % 1 : 0;
      const start = this.blendWeights.has(next) && key !== "airborne" && fade > 0
        ? next.time : phase * clip.duration;
      this.blendTo(next, fade);
      next.time = start;
    }
    this.current = name;
  };

  update(delta: number) {
    if (this.fadeTime < this.fadeDuration) {
      this.fadeTime = Math.min(this.fadeDuration, this.fadeTime + delta);
      const t = this.fadeTime / this.fadeDuration;
      const weight = t * t * (3 - 2 * t);
      for (const [action, from] of this.blendWeights) {
        const target = action === this.playing ? 1 : 0;
        action.setEffectiveWeight(from + (target - from) * weight);
        if (target === 0 && t === 1) {
          action.stop();
          this.blendWeights.delete(action);
        }
      }
    }
    this.mixer?.update(delta);
  }

  /** A resident can enter any part of an authored transfer, even on its first frame. */
  playResident = (
    name: PlayerAnimType, pace: number, authoredSeconds: number, pendingDelta: number, resume: boolean,
    standingUp = false,
  ) => {
    const mixer = this.mixer;
    if (!mixer || !Number.isFinite(authoredSeconds)) return false;
    const sittingDown = name === PLAYER_ANIM.SIT && authoredSeconds < this.sitDownDuration;
    const transfer = standingUp ? this.profile.transitions?.stand : sittingDown ? this.profile.transitions?.sit : undefined;
    const clipName = transfer ?? resolveModelClip(this.profile, name);
    // The same action usually spans hundreds of render frames.
    const clip = this.playing?.getClip().name === clipName ? this.playing.getClip()
      : this.clips.find(candidate => candidate.name === clipName);
    if (!clip || clip.duration <= 0) {
      mixer.stopAllAction();
      this.blendWeights.clear();
      this.playing = this.current = this.requested = null;
      return false;
    }
    const action = mixer.clipAction(clip);
    const changed = this.playing !== action;
    const baseRate = this.profile.timescales?.[name] ?? PLAYER_ANIM_TIMESCALE[name] ?? 1;
    if (changed || resume) {
      this.blendTo(action, resume ? 0 : this.current === PLAYER_ANIM.WAVE ? 0.38 : 0.2);
      action.clampWhenFinished = !!transfer;
      action.setLoop(transfer ? LoopOnce : LoopRepeat, transfer ? 1 : Infinity);
      this.current = this.requested = name;
    }
    action.setEffectiveTimeScale(baseRate * (Number.isFinite(pace) ? Math.max(0, pace) : 1));
    const intro = name === PLAYER_ANIM.SIT && !sittingDown ? this.sitDownDuration : 0;
    const duration = clip.duration;
    const phase = name === PLAYER_ANIM.WALK ? this.profile.residentWalkPhase ?? 0 : 0;
    const target = Math.max(0, authoredSeconds - intro) * baseRate + phase * duration;
    const expected = transfer ? Math.min(duration, target) : target % duration;
    const predicted = action.time + pendingDelta * action.getEffectiveTimeScale();
    let difference = Math.abs(expected - predicted);
    if (!transfer) {
      difference %= duration;
      difference = Math.min(difference, duration - difference);
    }
    if (!changed && !resume && difference < 0.065) return false;
    action.time = expected;
    mixer.update(0);
    return true;
  };

  getCurrentAction = () => this.current ?? PLAYER_ANIM.IDLE;
  getPlaybackAction = () => this.current;
}
