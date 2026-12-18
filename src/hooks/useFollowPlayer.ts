"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, Vector3 } from "three";
import { OrbitControls } from "three-stdlib";
import { PLAYER_MOTION } from "@/domain/player";
import { frameLerp } from "@/utils/math";

type AdjustView = (focus: Vector3, eye: Vector3, controls: OrbitControls, portrait: boolean, smoothing: number) => void;

export function useFollowPlayer(group: RefObject<Group>, targetHeight = 0, adjustView?: AdjustView, enabled = true) {
  const firstFrame = useRef(true);
  const offset = useRef(new Vector3());
  useFrame((state, delta) => {
    const object = group.current,
      controls = state.controls;
    if (!enabled || !object || !(controls instanceof OrbitControls) || !controls.enabled) return;
    offset.current.copy(object.position);
    offset.current.y += targetHeight;
    const smoothing = frameLerp(0.1, Math.min(delta, PLAYER_MOTION.maxDelta));
    adjustView?.(offset.current, state.camera.position, controls, state.size.width < state.size.height, smoothing);
    offset.current.sub(controls.target).multiplyScalar(firstFrame.current ? 1 : smoothing);
    firstFrame.current = false;
    controls.target.add(offset.current);
    state.camera.position.add(offset.current);
  });
}
