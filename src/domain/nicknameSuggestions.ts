import { parseNickname } from "@/domain/world";

const actions: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["딴청 피우는", ["밤톨", "토끼", "너구리", "고양이"]],
  ["물멍하는", ["수달", "왜가리", "오리", "개구리"]],
  ["다리 건너는", ["오리", "여우", "족제비", "달팽이"]],
  ["꽃 구경하는", ["다람쥐", "나비", "벌", "토끼"]],
  ["기지개 켜는", ["고양이", "여우", "새싹", "수달"]],
  ["낮잠 자는", ["판다", "고라니", "강아지", "너구리"]],
  ["도토리 줍는", ["다람쥐", "청설모", "들쥐", "어치"]],
  ["꼬리 흔드는", ["강아지", "여우", "늑대", "송사리"]],
  ["둥둥 떠가는", ["꽃잎", "조각배", "구름", "대잎"]],
  ["굴러가는", ["밤톨", "콩", "알밤", "자갈"]],
  ["빗방울 받는", ["연잎", "우산", "버섯", "항아리"]],
  ["노래하는", ["꾀꼬리", "개구리", "귀뚜라미", "종달새"]],
  ["풀 뜯는", ["토끼", "염소", "노루", "망아지"]],
  ["귀를 세운", ["토끼", "사막여우", "강아지", "노루"]],
  ["헤엄치는", ["송사리", "수달", "금붕어", "올챙이"]],
  ["깡충 뛰는", ["개구리", "산토끼", "참새", "메뚜기"]],
  ["바람 타는", ["민들레씨", "종이연", "단풍잎", "잠자리"]],
  ["사뿐 걷는", ["여우", "고양이", "삵", "족제비"]],
  ["꾸벅 조는", ["올빼미", "새끼곰", "판다", "오리"]],
  ["빙글 도는", ["바람개비", "팽이", "단풍씨", "물레방아"]],
];

export const NICKNAME_SUGGESTIONS: readonly string[] = actions.flatMap(([action, nouns]) =>
  nouns.map(noun => `${action} ${noun}`).filter(name => parseNickname(name) === name),
);

/** Draw without replacement until this visitor's entry screen has shown the full set. */
export function createNicknameSuggestions(random = Math.random) {
  let remaining: string[] = [];
  let previous = "";
  return (current: string) => {
    // A visitor can type the final unused suggestion themselves.
    if (remaining.length === 0 || (remaining.length === 1 && remaining[0] === current)) {
      remaining = [...NICKNAME_SUGGESTIONS];
      for (let i = remaining.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
      }
    }
    const last = remaining.length - 1;
    if (remaining[last] === current || remaining[last] === previous) {
      const swap = remaining.findIndex(name => name !== current && name !== previous);
      [remaining[last], remaining[swap]] = [remaining[swap], remaining[last]];
    }
    previous = remaining.pop()!;
    return previous;
  };
}
