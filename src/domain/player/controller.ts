import { PLAYER_ANIM, type EmoteAnim } from "@/constants/playerAnimations";
import { BENCH_SPEC } from "@/constants/world/objects";
import {
  Controls,
  PLAYER_MOTION,
  type PlayerPose,
  type MoveRequest,
} from "@/domain/player";
import { chooseInteraction } from "@/domain/interaction";
import type { Point, CollisionCheck } from "@/utils/pathfinder";
import { frameLerp, lerpAngle } from "@/utils/math";
import { advanceVertical, cameraMovement } from "./movement";
import { nearbyObjects, nearestSeat, type PlayerWorld } from "./proximity";
import { choosePlayerAnimation } from "./animation";

import type { PlaceTarget } from "@/constants/world/places";

export type PlayerKeys = Record<Controls, boolean>;
export const EMPTY_PLAYER_KEYS: PlayerKeys = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  run: false,
  jump: false,
  interact: false,
  emoteWave: false,
  emoteDance: false,
};

interface Commands {
  move: MoveRequest | null;
  sit: number;
  harvest: number;
  boat?: number;
  interact?: number;
  emote: { requestId: number; anim: EmoteAnim } | null;
}

interface FrameInput {
  delta: number;
  camera: { x: number; z: number };
  cameraTarget?: Point;
  keys: PlayerKeys;
  disabled: boolean;
  boatAvailable?: boolean;
  /** Model-specific speed; callers without a profile retain the legacy speed. */
  speedMultiplier?: number;
  footstepDistance?: number;
  commands: Commands;
}

export type PlayerEvent =
  | { kind: "jump" | "land" | "guestbook" | "boat" | "chime" }
  | { kind: "place"; target: PlaceTarget }
  | { kind: "footstep"; running: boolean }
  | { kind: "harvest"; index: number };

interface Environment extends PlayerWorld {
  placeTarget?(x: number, z: number): PlaceTarget | null;
  collision: CollisionCheck;
  findPath: (start: Point, end: Point) => Point[];
}

/** Deterministic frame controller. Its adapters own rendering, stores, sound and transport. */
export class PlayerController {
  private target = { x: 0, y: 0, z: 0, ry: 0 };
  private pose: PlayerPose = {
    x: 0,
    y: 0,
    z: 0,
    ry: 0,
    anim: PLAYER_ANIM.IDLE,
  };
  private vertical = { y: 0, velocity: 0, grounded: true };
  private seat: ReturnType<typeof nearestSeat> | null = null;
  private emote: EmoteAnim | null = null;
  private path: Point[] = [];
  private pathIndex = 0;
  private stepDistance = 0;
  private previousKeys = { interact: false, wave: false, dance: false };
  private consumed = { interact: 0, move: 0, sit: 0, harvest: 0, boat: 0, emote: 0 };
  private events: PlayerEvent[] = [];
  private nearby = {
    chime: false,
    bench: null as number | null,
    board: null as number | null,
    bamboo: null as number | null,
  };

  constructor(private readonly world: Environment, start = { x: 0, z: 0, ry: 0 }, initial?: { commands: Commands; keys: PlayerKeys }) {
    if (initial) {
      const { commands, keys } = initial;
      this.consumed = { interact: commands.interact ?? 0, boat: commands.boat ?? 0,
        move: commands.move?.requestId ?? 0, sit: commands.sit, harvest: commands.harvest, emote: commands.emote?.requestId ?? 0 };
      this.previousKeys = { interact: keys.interact, wave: keys.emoteWave, dance: keys.emoteDance };
    }
    Object.assign(this.target, start);
    Object.assign(this.pose, start);
  }

  private clearPath() {
    this.path = [];
    this.pathIndex = 0;
  }
  private stand() {
    if (!this.seat) return;
    this.target.x =
      this.seat.x + Math.sin(this.seat.ry) * BENCH_SPEC.standOffset;
    this.target.z =
      this.seat.z + Math.cos(this.seat.ry) * BENCH_SPEC.standOffset;
    this.target.y = 0;
    this.vertical = { y: 0, velocity: 0, grounded: true };
    this.seat = null;
  }

  step(input: FrameInput) {
    const dt = Number.isFinite(input.delta)
      ? Math.max(0, Math.min(input.delta, PLAYER_MOTION.maxDelta))
      : 0;
    this.events.length = 0;
    const { commands } = input;
    const keys = input.disabled ? EMPTY_PLAYER_KEYS : input.keys;
    const press = commands.interact ?? 0;
    const interact = !input.disabled &&
      (press !== this.consumed.interact || (keys.interact && !this.previousKeys.interact));
    const sit = !input.disabled && commands.sit !== this.consumed.sit;
    const boat = !input.disabled && (commands.boat ?? 0) !== this.consumed.boat;
    const harvest =
      !input.disabled && commands.harvest !== this.consumed.harvest;
    let requestedEmote: EmoteAnim | null =
      keys.emoteWave && !this.previousKeys.wave
        ? PLAYER_ANIM.WAVE
        : keys.emoteDance && !this.previousKeys.dance
          ? PLAYER_ANIM.DANCE
          : null;
    if (
      commands.emote &&
      commands.emote.requestId !== this.consumed.emote &&
      !input.disabled
    )
      requestedEmote = commands.emote.anim;
    this.previousKeys = {
      interact: input.keys.interact,
      wave: input.keys.emoteWave,
      dance: input.keys.emoteDance,
    };
    this.consumed.interact = press;
    this.consumed.sit = commands.sit;
    this.consumed.boat = commands.boat ?? 0;
    this.consumed.harvest = commands.harvest;
    this.consumed.emote = commands.emote?.requestId ?? 0;
    if (commands.move && commands.move.requestId !== this.consumed.move) {
      this.consumed.move = commands.move.requestId;
      this.clearPath();
      if (!input.disabled) {
        this.stand();
        this.emote = null;
        this.path = this.world.findPath(this.target, commands.move);
      }
    }
    if (input.disabled) this.clearPath();
    const keyboardMoving =
      keys.forward || keys.backward || keys.left || keys.right;

    const placeTarget = this.world.placeTarget?.(this.pose.x, this.pose.z) ?? null;
    if (this.seat) {
      if (interact || sit || keyboardMoving || keys.jump) this.stand();
      else {
        this.target.x = this.seat.x;
        this.target.y = BENCH_SPEC.groupY;
        this.target.z = this.seat.z;
        this.target.ry = this.seat.ry;
      }
    } else {
      this.nearby = nearbyObjects(this.world, this.target.x, this.target.z);
      const active = chooseInteraction({ sitting: false, ...this.nearby, boat: input.boatAvailable, place: !!placeTarget });
      const tapped = (sit && active === "sit") || (harvest && active === "harvest") ||
        (boat && active === "boat");
      const action = interact || tapped ? active : null;
      if (placeTarget && action === "place") {
        this.clearPath();
        this.events.push({ kind: "place", target: placeTarget });
      } else if (action === "sit" && this.nearby.bench !== null) {
        this.seat = nearestSeat(
          this.world.benches[this.nearby.bench],
          this.target.x,
          this.target.z,
        );
        this.clearPath();
        this.emote = null;
        this.vertical = { y: 0, velocity: 0, grounded: true };
      } else if (action === "guestbook" || action === "boat" || action === "chime") {
        this.events.push({ kind: action });
        this.clearPath();
      } else if (action === "harvest" && this.nearby.bamboo !== null) {
        this.events.push({ kind: "harvest", index: this.nearby.bamboo });
        if (this.vertical.grounded)
          this.vertical = {
            y: this.target.y,
            velocity: PLAYER_MOTION.jumpForce * 0.45,
            grounded: false,
          };
      } else if (requestedEmote && this.vertical.grounded) {
        this.emote = this.emote === requestedEmote ? null : requestedEmote;
        this.clearPath();
      }
    }

    let moving = false;
    let walked = false;
    if (!this.seat) {
      if (keyboardMoving) this.clearPath();
      const vertical = advanceVertical(this.vertical, keys.jump, dt);
      this.vertical = vertical;
      this.target.y = vertical.y;
      if (vertical.jumped) {
        this.events.push({ kind: "jump" });
        this.emote = null;
      }
      if (vertical.landed) this.events.push({ kind: "land" });
      let direction = { x: 0, z: 0 };
      const speedMultiplier = Number.isFinite(input.speedMultiplier)
        ? Math.max(0, Math.min(2, input.speedMultiplier!)) : 1;
      let step =
        (keys.run ? PLAYER_MOTION.runSpeed : PLAYER_MOTION.walkSpeed) * dt * speedMultiplier;
      let reachedPoint: Point | undefined;
      const forward = Number(keys.forward) - Number(keys.backward);
      const right = Number(keys.right) - Number(keys.left);
      if (forward || right) {
        const lookAt = input.cameraTarget ?? this.pose;
        direction = cameraMovement(
          forward,
          right,
          lookAt.x - input.camera.x,
          lookAt.z - input.camera.z,
        );
      } else {
        const point = this.path[this.pathIndex];
        if (point) {
          const dx = point.x - this.target.x,
            dz = point.z - this.target.z;
          const distance = Math.hypot(dx, dz);
          if (distance > 0.00001) {
            direction = { x: dx / distance, z: dz / distance };
            // Walk all the way to a corner before turning across the next segment.
            if (distance <= step) {
              step = distance;
              reachedPoint = point;
            }
          } else if (++this.pathIndex >= this.path.length) this.clearPath();
        }
      }
      moving = direction.x !== 0 || direction.z !== 0;
      if (moving) {
        const nextX = reachedPoint?.x ?? this.target.x + direction.x * step,
          nextZ = reachedPoint?.z ?? this.target.z + direction.z * step;
        const canX = !this.world.collision(nextX, this.target.z, this.target.y);
        if (canX) this.target.x = nextX;
        // Validate Z after the accepted X step: individually clear axis probes
        // can combine into a blocked diagonal destination at an obstacle corner.
        const canZ = !this.world.collision(this.target.x, nextZ, this.target.y);
        if (canZ) this.target.z = nextZ;
        const traveled = Math.hypot(
          canX ? direction.x * step : 0,
          canZ ? direction.z * step : 0,
        );
        walked = traveled > 0;
        if (walked && vertical.grounded) {
          this.stepDistance += traveled;
          const distance = input.footstepDistance !== undefined && Number.isFinite(input.footstepDistance) && input.footstepDistance > .1
            ? input.footstepDistance : (keys.run ? 1.7 : 1.25);
          if (this.stepDistance >= distance) {
            this.stepDistance = input.footstepDistance === undefined ? 0 : this.stepDistance - distance;
            this.events.push({ kind: "footstep", running: keys.run });
          }
        }
        if (this.path.length && dt > 0 && traveled === 0) this.clearPath();
        this.target.ry = Math.atan2(direction.x, direction.z);
        this.emote = null;
      }
    }
    const animation = choosePlayerAnimation(
      this.seat !== null,
      moving,
      keys.run,
      this.emote,
      this.pose.anim,
    );
    const t = frameLerp(0.15, dt);
    this.pose.x += (this.target.x - this.pose.x) * t;
    this.pose.y = this.target.y;
    this.pose.z += (this.target.z - this.pose.z) * t;
    this.pose.ry = lerpAngle(this.pose.ry, this.target.ry, frameLerp(0.12, dt));
    this.pose.anim = animation.anim;
    return {
      walked,
      pose: this.pose as Readonly<PlayerPose>,
      nearby: this.nearby as Readonly<ReturnType<typeof nearbyObjects>>,
      sitting: this.seat !== null,
      emoting: this.emote !== null,
      events: this.events as readonly PlayerEvent[],
      animation,
    };
  }
}
