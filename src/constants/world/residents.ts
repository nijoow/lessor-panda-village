import { PLAYER_ANIM as A, type PlayerAnimType } from "@/constants/playerAnimations";
import { REPA_BENCH_SEAT } from "./riverWalk";

export type ResidentId = "repa" | "remi";
export const RESIDENT_IDS = ["repa", "remi"] as const;
export const RESIDENT_NAMES = { repa: "레파", remi: "레미" };
export const ROUTINE_SECONDS = 80;

interface Stop {
  x: number; z: number; arrival: number; leave: number; ry: number; rest: PlayerAnimType;
}
export const RESIDENT_STOPS: Record<ResidentId, readonly Stop[]> = {
  repa: [
    { ...REPA_BENCH_SEAT, arrival: 0, leave: 17, rest: A.SIT },
    { ...REPA_BENCH_SEAT, x: REPA_BENCH_SEAT.x - 1.28, arrival: 18.4, leave: 18.4, rest: A.IDLE },
    { x: -27.6, z: 29.0, arrival: 21, leave: 32, ry: -0.9, rest: A.IDLE },
    { x: -30.2, z: 28.7, arrival: 36, leave: 51, ry: -1.8, rest: A.IDLE },
    { x: -27.6, z: 29.0, arrival: 55, leave: 67, ry: Math.PI, rest: A.IDLE },
    { ...REPA_BENCH_SEAT, x: REPA_BENCH_SEAT.x - 1.28, arrival: 70.6, leave: 70.6, rest: A.IDLE },
    { ...REPA_BENCH_SEAT, arrival: 72, leave: 80, rest: A.SIT },
  ],
  remi: [
    { x: -27.5, z: 27.2, arrival: 0, leave: 7, ry: 1.4, rest: A.IDLE },
    { x: -33.8, z: 27.8, arrival: 14, leave: 22, ry: -0.35, rest: A.IDLE },
    { x: -40.2, z: 28, arrival: 29, leave: 34, ry: 0.7, rest: A.DANCE },
    { x: -33.8, z: 28, arrival: 41, leave: 44, ry: 0.8, rest: A.IDLE },
    { x: -27.5, z: 27.2, arrival: 51, leave: 68, ry: 0, rest: A.IDLE },
    { x: -24.8, z: 27, arrival: 71, leave: 75, ry: 1.5, rest: A.DANCE },
    { x: -27.5, z: 27.2, arrival: 80, leave: 80, ry: 1.4, rest: A.IDLE },
  ],
};
