import type { KeyboardControlsEntry } from "@react-three/drei";
import { Controls } from "@/domain/player";

/** The game and isolated model review use the same physical key bindings. */
export const PLAYER_KEYBOARD_MAP: KeyboardControlsEntry<Controls>[] = [
  { name: Controls.forward, keys: ["ArrowUp", "KeyW"] },
  { name: Controls.backward, keys: ["ArrowDown", "KeyS"] },
  { name: Controls.left, keys: ["ArrowLeft", "KeyA"] },
  { name: Controls.right, keys: ["ArrowRight", "KeyD"] },
  { name: Controls.run, keys: ["ShiftLeft", "ShiftRight"] },
  { name: Controls.jump, keys: ["Space"] },
  { name: Controls.interact, keys: ["KeyE"] },
  { name: Controls.emoteWave, keys: ["Digit1"] },
  { name: Controls.emoteDance, keys: ["Digit2"] },
];

export const PLAYER_CONTROL_BY_CODE: ReadonlyMap<string, Controls> = new Map(
  PLAYER_KEYBOARD_MAP.flatMap(({ name, keys }) => keys.map((key) => [key, name])),
);
