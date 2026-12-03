import { textLength } from "@/domain/text";

export const GLOBAL_WORLD_KEY = "panda-village";
export const GUESTBOOK_PLACE_ID = "village:guestbook";
export const MAX_NICKNAME_LENGTH = 10;
export const MAX_CHAT_LENGTH = 100;

export function parseNickname(raw: string): string | null {
  const nickname = raw.trim();
  return nickname && textLength(nickname) <= MAX_NICKNAME_LENGTH ? nickname : null;
}

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
