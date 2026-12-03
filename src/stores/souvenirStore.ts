import { create } from "zustand";
import { SOUVENIR_IDS, type SouvenirId } from "@/domain/souvenirs";
import { UUID_PATTERN } from "@/domain/world";
import { createUuid } from "@/utils/uuid";

const VISITOR_KEY = "panda-village:visitor-v1";
const prefix = (visitor: string) => "panda-village:souvenirs:" + visitor + ":";
let memoryVisitor: string | undefined;

export function localVisitorId() {
  try {
    const saved = localStorage.getItem(VISITOR_KEY);
    if (saved?.startsWith("local-") && UUID_PATTERN.test(saved.slice(6))) {
      memoryVisitor = saved;
      return saved;
    }
    memoryVisitor ??= "local-" + createUuid();
    localStorage.setItem(VISITOR_KEY, memoryVisitor);
  } catch {
    memoryVisitor ??= "local-" + createUuid();
  }
  return memoryVisitor;
}

interface Collection {
  owned: readonly SouvenirId[];
  latest: SouvenirId | null;
  restore(): void;
  collect(id: SouvenirId): void;
}
export const useSouvenirs = create<Collection>((set, get) => ({
  owned: [], latest: null,
  restore() {
    const key = prefix(localVisitorId());
    try {
      const owned = SOUVENIR_IDS.filter(id => get().owned.includes(id) || localStorage.getItem(key + id) === "1");
      if (owned.length !== get().owned.length) set({ owned });
    } catch { /* Storage is optional during a visit. */ }
  },
  collect(id) {
    if (!SOUVENIR_IDS.includes(id) || get().owned.includes(id)) return;
    const key = prefix(localVisitorId()) + id;
    let announced = true;
    try { announced = localStorage.getItem(key) !== "1"; localStorage.setItem(key, "1"); } catch {}
    set({ owned: [...get().owned, id], latest: announced ? id : get().latest });
  },
}));
