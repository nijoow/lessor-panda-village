import { create } from "zustand";

/**
 * 플레이어가 현재 서 있는 존 상태.
 * Player가 매 프레임 위치로 판정해 갱신하고, ZoneBanner가 구독해
 * 존이 바뀔 때 진입 배너를 띄운다.
 */
interface ZoneState {
  hasWalked: boolean;
  currentZoneId: string | null;
  currentZoneName: string | null;
  /** 배너 재생 트리거 (같은 존 재진입도 구분하기 위한 증가 카운터) */
  enterCount: number;
  setZone: (id: string | null, name: string | null) => void;
}

export const useZoneStore = create<ZoneState>((set) => ({
  hasWalked: false,
  currentZoneId: null,
  currentZoneName: null,
  enterCount: 0,
  setZone: (id, name) =>
    set((state) =>
      state.currentZoneId === id
        ? state
        : {
            currentZoneId: id,
            currentZoneName: name,
            enterCount: state.enterCount + 1,
          },
    ),
}));
