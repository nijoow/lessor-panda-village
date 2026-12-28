import { useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import type { Vector3 } from "three";
import { useMoveTargetStore } from "@/stores/moveTargetStore";

export function useGroundTap(disableClick?: boolean, onPoint?: (point: Vector3) => void) {
  const requestMove = useMoveTargetStore((state) => state.requestMove);

  const tap = useRef<{ id: number; x: number; y: number } | null>(null);
  const startTap = (event: ThreeEvent<PointerEvent>) => {
    if (disableClick || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 2)) {
      tap.current = null;
      return;
    }
    tap.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const cancelDrag = (event: ThreeEvent<PointerEvent>) => {
    const start = tap.current;
    if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8)
      tap.current = null;
  };
  const finishTap = (event: ThreeEvent<PointerEvent>) => {
    const start = tap.current;
    tap.current = null;
    if (disableClick || !start || start.id !== event.pointerId ||
        Math.hypot(start.x - event.clientX, start.y - event.clientY) > 8) return;
    const point = event.point.clone();
    onPoint?.(point);
    requestMove(point.x, point.z);
  };

  return {
    onPointerDown: startTap, onPointerMove: cancelDrag, onPointerUp: finishTap,
    onPointerCancel: () => { tap.current = null; },
  };
}
