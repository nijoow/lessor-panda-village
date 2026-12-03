"use client";

import { memo, useEffect, useMemo } from "react";
import { Text } from "@react-three/drei";
import { SIGN_FONT } from "@/constants/villageBrand";
import { NOTICE_BOARDS, type NoticeBoardPlacement } from "@/constants/world";
import { useGuestbookStore } from "@/stores/guestbookStore";
import { BOARD_SLOT_COUNT } from "@/domain/guestbook";
import { BOARD_LAMP, buildNoticeBoard, buildPinnedNotes } from "./environment/noticeBoardGeometry";

const Board = ({ placement, isNight }: { placement: NoticeBoardPlacement; isNight: boolean }) => {
  const notes = useGuestbookStore((state) => state.notes);
  const frame = useMemo(() => buildNoticeBoard(), []);
  const cards = useMemo(() => buildPinnedNotes(
    notes.slice(0, BOARD_SLOT_COUNT).map(note => note.colorKey)
  ), [notes]);
  useEffect(() => () => frame.dispose(), [frame]);
  useEffect(() => () => cards?.dispose(), [cards]);
  return (
    <group position={[placement.x, 0, placement.z]} rotation={[0, placement.rotation, 0]}>
      <mesh geometry={frame} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.86} />
      </mesh>
      {cards && (
        <mesh geometry={cards} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.96} />
        </mesh>
      )}
      <Text
        font={SIGN_FONT}
        position={[0, 2.095, 0.49]}
        fontSize={0.16}
        color="#573e2e"
        anchorX="center"
        anchorY="middle"
      >
        방명록
      </Text>
      <mesh position={BOARD_LAMP}>
        <boxGeometry args={[0.14, 0.238, 0.128]} />
        <meshStandardMaterial
          color={isNight ? "#ffe6ac" : "#e3c796"}
          emissive={isNight ? "#ffb454" : "#000000"}
          emissiveIntensity={isNight ? 1.6 : 0}
          roughness={0.7}
        />
      </mesh>
    </group>
  );
};

export const NoticeBoards = memo(function NoticeBoards({ isNight }: { isNight: boolean }) {
  return NOTICE_BOARDS.map(placement => (
    <Board key={placement.placeId} placement={placement} isNight={isNight} />
  ));
});
