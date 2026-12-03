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
    this.mixer = null;
    this.requested = null;
    this.current = null;
    this.playing = null;
    this.transitionTarget = null;
  };

  private finishTransition = ({ action }: { action: AnimationAction }) => {
    if (action !== this.playing || !this.transitionTarget) return;
    const next = this.transitionTarget;
    this.transitionTarget = null;
    action.fadeOut(0.12);
    next.reset().setLoop(LoopRepeat, Infinity).fadeIn(0.12).play();
    this.playing = next;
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
    const phase = this.profile.phaseMatchedLocomotion
      && locomotion(this.requested) && locomotion(key) && this.playing
      ? (this.playing.time / this.playing.getClip().duration) % 1 : 0;
    const clipName = key === 'airborne'
      ? this.profile.airborneClip
      : resolveModelClip(this.profile, name);
    const clip = this.clips.find((candidate) => candidate.name === clipName);
    this.requested = key;
    this.transitionTarget = null;
    if (!clip) {
      // Unsupported motion must stop idle instead of claiming to walk or sit.
      mixer.stopAllAction();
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
    this.playing?.fadeOut(fade);
    next.setEffectiveTimeScale(timeScale);
    next.clampWhenFinished = key === 'airborne';
    next.setLoop(key === 'airborne' ? LoopOnce : LoopRepeat, Infinity);
    if (transition) {
      const enter = mixer.clipAction(transition);
      enter.clampWhenFinished = true;
      enter.reset().setLoop(LoopOnce, 1).fadeIn(0.12).play();
      this.playing = enter;
      this.transitionTarget = next;
    } else {
      next.reset().fadeIn(fade).play();
      next.time = phase * clip.duration;
      this.playing = next;
    }
    this.current = name;
  };

  update(delta: number) {
    this.mixer?.update(delta);
  }

  /** Match the shared resident routine while letting the mixer run freely between corrections. */
  playResident = (
    name: PlayerAnimType, pace: number, authoredSeconds: number, pendingDelta: number, resume: boolean,
  ) => {
    if (!this.mixer || !Number.isFinite(authoredSeconds)) return false;
    if (resume && this.playing && (name !== this.current || this.playing.getEffectiveWeight() < 0.99)) {
      this.mixer.stopAllAction();
      this.playing = this.transitionTarget = null;
      this.current = this.requested = null;
    }
    const fresh = this.requested === null;
    const changed = this.requested !== name;
    this.play(name, fresh || resume ? 0 : 0.2, pace);
    let action = this.playing;
    if (!action) return false;
    let finishedIntro = false;
    // A late arrival at the bench can already be several loops past sitting down.
    if (this.transitionTarget && authoredSeconds >= action.getClip().duration) {
      action.stop();
      action = this.transitionTarget;
      this.transitionTarget = null;
      action.reset().setLoop(LoopRepeat, Infinity).setEffectiveWeight(1).play();
      this.playing = action;
      finishedIntro = true;
    }
    const intro = name === PLAYER_ANIM.SIT && !this.transitionTarget ? this.sitDownDuration : 0;
    const baseRate = this.profile.timescales?.[name] ?? PLAYER_ANIM_TIMESCALE[name] ?? 1;
    const duration = action.getClip().duration;
    if (duration <= 0) return false;
    const target = Math.max(0, authoredSeconds - intro) * baseRate;
    const expected = this.transitionTarget ? Math.min(duration, target) : target % duration;
    const predicted = action.time + pendingDelta * action.getEffectiveTimeScale();
    let difference = Math.abs(expected - predicted);
    if (!this.transitionTarget) {
      difference %= duration;
      difference = Math.min(difference, duration - difference);
    }
    if (!changed && !finishedIntro && difference < 0.065) return false;
    if (resume || fresh) action.stopFading().setEffectiveWeight(1);
    action.time = expected;
    this.mixer.update(0);
    return true;
  };

  getCurrentAction = () => this.current ?? PLAYER_ANIM.IDLE;
  getPlaybackAction = () => this.current;
}
