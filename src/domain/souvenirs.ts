import { LEAF_CLEARING, STONE_BEACH } from "@/constants/world/riverWalk";

export const SOUVENIRS = {
  sticker: { name: "손바닥 스티커", description: "강가에서 처음 인사를 나눈 날.", hint: "레파나 레미에게 인사하기" },
  postcard: { name: "강가 엽서", description: "레파 곁에 앉아 함께 쉰 날.", hint: "레파와 벤치에 앉기" },
  pebble: { name: "줄무늬 조약돌", description: "다리 아래 자갈밭에서 주운 돌.", hint: "강가의 자갈밭 살펴보기" },
  bookmark: { name: "대잎 책갈피", description: "강 건너 대잎 쉼터에서 찾은 잎.", hint: "다리 건너 대잎 쉼터 둘러보기" },
  petalSail: { name: "꽃잎 돛", description: "꽃바구니에 닿은 첫 배의 분홍 돛.", hint: "강 건너 꽃바구니에 꽃잎 배 보내기" },
  foldingSketch: { name: "레미의 배 접기 순서도", description: "반으로 접고, 귀퉁이를 모으고, 양쪽을 펼치면 배 한 척. 레미의 첫 화살표는 종이 바깥으로 삐죽 나갔어.", hint: "강 건너 작업실의 의자 밑 살펴보기" },
} as const;
export type SouvenirId = keyof typeof SOUVENIRS;
export const FINDS = [
  { id: "pebble", ...STONE_BEACH },
  { id: "bookmark", ...LEAF_CLEARING },
] as const;
export const SOUVENIR_IDS = Object.keys(SOUVENIRS) as SouvenirId[];
