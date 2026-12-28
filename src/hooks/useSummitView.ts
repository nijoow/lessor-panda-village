"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Group, MathUtils, Spherical, Vector3 } from "three";
import { OrbitControls } from "three-stdlib";
import { BRIDGES } from "@/constants/world";
import { WIND_SUMMIT } from "@/constants/world/windPass";

// After the visitor stops at the summit, turn toward the crossing once.
// Orbit input immediately hands the view back until the next visit.
export function useSummitView(group: RefObject<Group>, enabled = true) {
  const controls = useThree(state => state.controls);
  const view = useRef({ spent: false, still: 0, lastX: 0, lastZ: 0,
    offset: new Vector3(), orbit: new Spherical(), inSummit: false, dragging: false });
  useEffect(() => {
    if (!(controls instanceof OrbitControls)) return;
    const state = view.current;
    const start = () => { state.dragging = true; if (state.inSummit) state.spent = true; };
    const end = () => { state.dragging = false; };
    controls.addEventListener("start", start);
    controls.addEventListener("end", end);
    return () => {
      controls.removeEventListener("start", start);
      controls.removeEventListener("end", end);
    };
  }, [controls]);
  useFrame(({ camera }, delta) => {
    if (!enabled || !group.current || !(controls instanceof OrbitControls) || !controls.enabled) return;
    const { x, z } = group.current.position;
    const state = view.current;
    const distance = Math.hypot(x - WIND_SUMMIT.x, z - WIND_SUMMIT.z);
    state.inSummit = distance < 2;
    if (distance > 4) state.spent = false;
    const moved = Math.hypot(x - state.lastX, z - state.lastZ) > 0.08 * delta;
    state.lastX = x;
    state.lastZ = z;
    if (!state.inSummit || state.spent || state.dragging || moved) {
      state.still = 0;
      return;
    }
    state.still += Math.min(delta, 0.1);
    if (state.still < 0.55) return;
    const bridge = BRIDGES[0];
    const yaw = Math.atan2(x - bridge.x, z - bridge.z);
    const orbit = state.orbit.setFromVector3(state.offset.copy(camera.position).sub(controls.target));
    const turn = Math.atan2(Math.sin(yaw - orbit.theta), Math.cos(yaw - orbit.theta));
    const ease = 1 - Math.exp(-4 * Math.min(delta, 0.1));
    orbit.theta += turn * ease;
    orbit.phi = MathUtils.lerp(orbit.phi, Math.PI * 0.43, ease);
    orbit.radius = MathUtils.lerp(orbit.radius, 14, ease);
    camera.position.copy(controls.target).add(state.offset.setFromSpherical(orbit));
    controls.update();
    if (state.still > 2.5) state.spent = true;
  });
}
