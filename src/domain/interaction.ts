export interface NearbyInteractions {
  sitting: boolean;
  chime: boolean;
  bench: number | null;
  board: number | null;
  bamboo: number | null;
  place?: boolean;
  boat?: boolean;
}

export type InteractionKind = "stand" | "sit" | "guestbook" | "harvest" | "boat" | "place" | "chime";

/** One priority policy for keyboard actions and the displayed UI action. */
export function chooseInteraction(
  nearby: NearbyInteractions,
): InteractionKind | null {
  if (nearby.sitting) return "stand";
  if (nearby.place) return "place";
  if (nearby.bench !== null) return "sit";
  if (nearby.board !== null) return "guestbook";
  if (nearby.chime) return "chime";
  if (nearby.bamboo !== null) return "harvest";
  if (nearby.boat) return "boat";
  return null;
}
