import { windHillHeight } from "@/constants/world/windPass";
import { Color, Euler, Quaternion, Vector3 } from "three";
import {
  TREES, ROCKS, STONE_PATHS,
  FLOWERS,
  FENCES,
  DIRT_PATCHES,
} from "@/constants/world";
import { staticInstance, type StaticInstanceRecord } from "./instanceData";
import type { WildflowerKind } from "./wildflowerGeometry";

// ---------- 그라운드 클러터 (풀숲·자갈) — 결정적 산개 ----------
const rand01 = (seed: number) => {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * 나무 한 그루의 결정적 변주.
 *
 * 같은 지오메트리를 300그루 가까이 인스턴싱하면 숲 전체가 복제 붙여넣기처럼
 * 보인다. 개체마다 방향과 비율을 흔들어 준다.
 *
 * 한 그루의 몸통·수관이 여러 <Instances> 그룹에 나뉘어 있으므로 같은
 * 인덱스는 반드시 같은 값을 내야 조각이 어긋나지 않는다. species로 수종을
 * 갈라 침엽수와 활엽수가 같은 패턴을 반복하지 않게 한다.
 */
export const treeVariation = (i: number, species: number) => ({
  spin: rand01(i * 3.7 + species) * Math.PI * 2,
  wide: 0.85 + rand01(i * 5.9 + species + 11) * 0.32,
  deep: 0.85 + rand01(i * 8.3 + species + 23) * 0.32,
  tall: 0.9 + rand01(i * 17.3 + species + 71) * 0.24,
  tiltX: (rand01(i * 11.1 + species + 37) - 0.5) * 0.26,
  tiltZ: (rand01(i * 13.7 + species + 53) - 0.5) * 0.26,
});

const ROUND_SEED = 400;

interface PebbleData {
  x: number;
  z: number;
  s: number;
  rot: number;
  shade: number;
}

// 흙길 위 자갈
const PEBBLES: PebbleData[] = (() => {
  const pebbles: PebbleData[] = [];
  DIRT_PATCHES.forEach((d, di) => {
    const count = 3 + (di % 3);
    for (let i = 0; i < count; i++) {
      const seed = di * 500 + i + 77;
      const a = rand01(seed) * Math.PI * 2;
      const r = rand01(seed + 0.4) * d.radius * 0.8;
      pebbles.push({
        x: d.x + Math.cos(a) * r,
        z: d.z + Math.sin(a) * r,
        s: 0.5 + rand01(seed + 0.2) * 0.8,
        rot: rand01(seed + 0.6) * Math.PI,
        shade: rand01(seed + 0.8),
      });
    }
  });
  return pebbles;
})();

const ROUND_TREES = TREES.filter(tree => tree.variant === "round");

// A complete specimen shares one root transform from the buttresses to the last leaf.
const ROUND_TREE_RECORDS = ROUND_TREES.map((tree, i) => {
  const v = treeVariation(i, ROUND_SEED);
  return staticInstance({
    position: [tree.x, windHillHeight(tree.x, tree.z), tree.z],
    scale: [tree.scale * v.wide, tree.scale * v.tall, tree.scale * v.deep],
    rotation: [0, v.spin, 0],
  });
});

export const BROADLEAF_STANDS = [
  ROUND_TREE_RECORDS.filter((_, i) => i % 3 !== 1),
  ROUND_TREE_RECORDS.filter((_, i) => i % 3 === 1),
];

export const PEBBLE_RECORDS = PEBBLES.map((p) =>
  staticInstance({
    position: [p.x, 0.05 * p.s, p.z],
    scale: [p.s, p.s * 0.6, p.s],
    rotation: [0, p.rot, 0],
  }),
);

export const FLOWER_RECORDS: Record<WildflowerKind, StaticInstanceRecord[]> = {
  daisies: [], violets: [],
};
FLOWERS.forEach(({ pos, color }, i) => {
  const kind = color === "#a78bfa" || color === "#ff99cc" ? "violets" : "daisies";
  const size = 0.84 + rand01(i + 37) * 0.37;
  FLOWER_RECORDS[kind].push(staticInstance({
    position: pos, rotation: [0, rand01(i + 3) * Math.PI * 2, 0],
    scale: [size, size * (0.92 + rand01(i + 9) * 0.18), size],
    color: new Color("#fffdf2").lerp(new Color(color), 0.085),
  }));
});

const fencePosts = new Map<string, StaticInstanceRecord>();
export const FENCE_RAIL_RECORDS: StaticInstanceRecord[] = [];
for (const { lines, dist } of FENCES) {
  for (const side of ["south", "north", "west", "east"] as const) {
    const acrossX = side === "south" || side === "north";
    const edge = side === "south" || side === "east" ? dist : -dist;
    const yaw = acrossX ? 0 : Math.PI / 2;
    for (const centre of lines[side]) {
      const x = acrossX ? centre : edge, z = acrossX ? edge : centre;
      for (const offset of [-1, 1]) {
        const px = acrossX ? x + offset : x, pz = acrossX ? z : z + offset;
        const key = px + "," + pz;
        if (fencePosts.has(key)) continue;
        const seed = px * 97 + pz * 11;
        const height = 0.96 + 0.07 * rand01(seed + 19);
        fencePosts.set(key, staticInstance({
          position: [px, 0.9 * height, pz],
          rotation: [0, Math.floor(rand01(seed) * 4) * Math.PI / 2, 0],
          scale: [1, height, 1],
        }));
      }
      for (const h of [0.6, 1.4]) {
        FENCE_RAIL_RECORDS.push(staticInstance({
          position: [x, h, z], rotation: [0, yaw, 0],
          color: ["#ffffff", "#f4eadb", "#faf4e9"][Math.floor(rand01(x * 7 + z + h) * 3)],
        }));
      }
    }
  }
}
export const FENCE_POST_RECORDS = [...fencePosts.values()];

function trailRotation(x: number, z: number, yaw: number): [number, number, number] {
  if (!windHillHeight(x, z)) return [0, yaw, 0];
  const up = new Vector3(0, 1, 0);
  const normal = new Vector3(windHillHeight(x - 0.5, z) - windHillHeight(x + 0.5, z), 1,
    windHillHeight(x, z - 0.5) - windHillHeight(x, z + 0.5)).normalize();
  const tilt = new Quaternion().setFromUnitVectors(up, normal);
  const angles = new Euler().setFromQuaternion(tilt.multiply(new Quaternion().setFromAxisAngle(up, yaw)));
  return [angles.x, angles.y, angles.z];
}

// Some slabs share a pocket across the path, leaving longer stretches of bare
// earth between them. Endpoints and counts still come from the authored trail.
export const TRAIL_STONES = (() => {
  const buckets: StaticInstanceRecord[][] = [[], [], []];
  STONE_PATHS.forEach(({ start, end, width = 2, density = 1.5 }, path) => {
    const dx = end[0] - start[0], dz = end[1] - start[1], length = Math.hypot(dx, dz);
    const count = Math.floor(length * density);
    if (!count) return;
    const stride = length / count;
    const pockets: { along: number; paired: boolean; seed: number }[] = [];
    let reach = 0.47;
    for (let i = 0; i < count;) {
      const seed = path * 307 + 17 * i;
      const paired = i + 1 < count && width >= 1.35 && rand01(seed + 29) < 0.32;
      pockets.push({ along: reach, paired, seed });
      reach += 0.74 + 1.14 * rand01(seed + 31) + (paired ? 0.29 : 0);
      i += paired ? 2 : 1;
    }
    const span = pockets[pockets.length - 1].along + 0.51;
    for (const pocket of pockets) {
      const drift = (rand01(pocket.seed + 37) - 0.5) * width * (pocket.paired ? 0.10 : 0.46);
      const hand = rand01(pocket.seed + 39) < 0.5 ? -1 : 1;
      for (let n = 0; n < (pocket.paired ? 2 : 1); n++) {
        const seed = pocket.seed + n * 11, side = (n ? -1 : 1) * hand;
        const variant = Math.floor(rand01(seed + 2) * 3);
        const across = drift + (pocket.paired ? side * width * (0.18 + 0.075 * rand01(seed + 7)) : 0);
        const along = (pocket.along + (pocket.paired ? side * (0.09 + 0.10 * rand01(seed + 5)) : 0)) / span;
        const smaller = pocket.paired && n === 1;
        const breadth = smaller ? 0.48 + 0.18 * rand01(seed + 13) : 0.73 + 0.37 * rand01(seed + 13);
        const x = start[0] + along * dx - across * dz / length;
        const z = start[1] + along * dz + across * dx / length;
        buckets[variant].push(staticInstance({
          position: [x, windHillHeight(x, z) - 0.007, z],
          rotation: trailRotation(x, z, Math.atan2(dx, dz) + (rand01(seed + 11) - 0.5) * 2.04),
          scale: [Math.min(width * 0.61, 1.25) * breadth, 0.76 + rand01(seed + 17) * 0.25,
            Math.min(stride * 1.25, 1.2) * (0.78 + rand01(seed + 19) * 0.43) * (smaller ? 0.71 : 1)],
          color: ["#fff9ed", "#f7f4dc", "#eee9dc"][Math.floor(rand01(seed + 23) * 3)],
        }));
      }
    }
  });
  return buckets;
})();

export const ROCK_RECORDS = [0, 1, 2].map(variant => ROCKS.filter(
  r => Math.abs(Math.round(r.rotation * 8)) % 3 === variant,
).map(r => staticInstance({
  position: [r.x, windHillHeight(r.x, r.z), r.z], rotation: [0, r.rotation, 0], scale: r.scale,
  color: ["#f8f5e9", "#f0f3ec", "#fff3e3"][variant],
})));
