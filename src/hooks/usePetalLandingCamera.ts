import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import { OrbitControls } from "three-stdlib";
import { petalCoursePoint } from "@/constants/world/petalLanding";
import { PETAL_TARGET_POSITION } from "@/domain/petalBoat";
import { usePetalBoatStore } from "@/stores/petalBoatStore";

const basket = petalCoursePoint(PETAL_TARGET_POSITION, 1);

/** Frame the crossing from upstream. A drag or zoom immediately takes over. */
export function usePetalLandingCamera() {
  const controls = useThree(s => s.controls);
  const shot = useRef({
    onBank: false, moving: false, restoreOnExit: false, gesturing: false,
    previous: new Vector3(), destination: new Vector3(), relative: new Vector3(),
  });

  useEffect(() => {
    if (!(controls instanceof OrbitControls)) return;
    const state = shot.current;
    const start = () => {
      state.gesturing = true;
      state.moving = false;
      state.restoreOnExit = false;
    };
    const end = () => { state.gesturing = false; };
    controls.addEventListener("start", start);
    controls.addEventListener("end", end);
    return () => {
      controls.removeEventListener("start", start);
      controls.removeEventListener("end", end);
    };
  }, [controls]);

  return (focus: Vector3, eye: Vector3, orbit: OrbitControls, portrait: boolean, smoothing: number) => {
    const state = shot.current;
    const onBank = usePetalBoatStore.getState().launchPosition !== null;
    if (onBank !== state.onBank) {
      state.onBank = onBank;
      if (onBank && !state.gesturing) {
        // Re-entering during the return transition keeps the original walking view.
        if (!state.moving) state.previous.subVectors(eye, orbit.target);
        if (portrait) state.destination.set(11, 11, -13);
        else state.destination.set(7.8, 7.5, -8.1);
        state.moving = true;
        state.restoreOnExit = true;
      } else {
        state.destination.copy(state.previous);
        state.moving = state.restoreOnExit;
        state.restoreOnExit = false;
      }
    }
    if (onBank) {
      focus.x += (basket.x - focus.x) * 0.48;
      focus.z += (basket.z - focus.z) * 0.48;
      focus.y *= 0.78;
    }
    if (!state.moving) return;
    state.relative.subVectors(eye, orbit.target).lerp(state.destination, smoothing);
    if (state.relative.distanceToSquared(state.destination) < 0.0001) {
      state.relative.copy(state.destination);
      state.moving = false;
    }
    eye.copy(orbit.target).add(state.relative);
    orbit.object.lookAt(orbit.target);
  };
}
