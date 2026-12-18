import { isLeaf, recentDecorations, type Decoration } from "@/domain/windChime";
import { UUID_PATTERN } from "@/domain/world";

const CACHE_KEY = "repa-village-wind-chime-v1";

export function readChimeCache(): Decoration[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "[]");
    if (!Array.isArray(data)) return [];
    return recentDecorations(data.filter(entry =>
      entry && typeof entry.id === "string" && UUID_PATTERN.test(entry.id) &&
      isLeaf(entry.leaf) && Number.isFinite(entry.time),
    ));
  } catch {
    return [];
  }
}

export function writeChimeCache(entries: Decoration[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(recentDecorations(entries)));
  } catch {
    // The current visit still retains its leaves in memory.
  }
}
