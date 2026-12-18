export const LEAVES = {
  bamboo: { name: "대잎", color: "#75975e", pitch: 392, overtone: 2 },
  cherry: { name: "벚꽃잎", color: "#e798a5", pitch: 493.88, overtone: 3 },
  maple: { name: "단풍잎", color: "#ca6244", pitch: 587.33, overtone: 4 },
  ginkgo: { name: "은행잎", color: "#dbad41", pitch: 659.25, overtone: 2.5 },
} as const;
export type Leaf = keyof typeof LEAVES;
export const LEAF_IDS = Object.keys(LEAVES) as Leaf[];
export const RECENT_LIMIT = 5;
const SEED: Leaf[] = ["bamboo", "cherry", "maple"];

export function isLeaf(value: unknown): value is Leaf {
  return typeof value === "string" && Object.hasOwn(LEAVES, value);
}

export interface Decoration {
  id: string;
  leaf: Leaf;
  time: number;
}

export function recentDecorations(entries: Decoration[]) {
  return [...new Map(entries.map(entry => [entry.id, entry])).values()]
    .sort((a, b) => b.time - a.time || b.id.localeCompare(a.id))
    .slice(0, RECENT_LIMIT);
}

export function hangingLeaves(recent: Decoration[]): Leaf[] {
  const leaves = recent.slice(0, RECENT_LIMIT).map(entry => entry.leaf);
  return leaves.concat(SEED.slice(leaves.length));
}

export function chimeChord(leaves: readonly Leaf[]) {
  return leaves.slice(0, RECENT_LIMIT).map((leaf, index) => ({
    pitch: LEAVES[leaf].pitch,
    overtone: LEAVES[leaf].overtone,
    delay: index * 0.055,
  }));
}
