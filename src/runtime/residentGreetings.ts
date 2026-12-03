import type { ResidentId } from "@/constants/world/residents";
import { preferredGreeting, type Greeting } from "@/domain/residents";
import { villageNow } from "@/runtime/villageClock";

const greetings: Partial<Record<ResidentId, Greeting>> = {};
export const lastGreeting = (id: ResidentId) => greetings[id];
export function receiveGreeting(next: Greeting) {
  greetings[next.resident] = preferredGreeting(greetings[next.resident], next, villageNow());
}
