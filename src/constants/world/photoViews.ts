import { RIVER_BENCH } from "./riverWalk";
import { RIVERSIDE } from "./riverside";

const bridge = RIVERSIDE.bridges![0];
export const PHOTO_VIEWS = {
  bench: {
    label: "강가 벤치 정면",
    position: [RIVER_BENCH.x - 2, 4.3, RIVER_BENCH.z - 14],
    target: [RIVER_BENCH.x - 1, 1.3, RIVER_BENCH.z - 1],
  },
  bridge: {
    label: "다리와 마을 풍경",
    position: [bridge.x + 4, 7, bridge.z - 13],
    target: [bridge.x - 1, 1.3, bridge.z + 1],
  },
} satisfies Record<string, { label: string; position: [number, number, number]; target: [number, number, number] }>;

export type PhotoView = keyof typeof PHOTO_VIEWS;
