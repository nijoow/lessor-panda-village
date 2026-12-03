"use client";

import { Html } from "@react-three/drei";
import { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useChatStore } from "@/stores/chatStore";

interface Props {
  playerId: string;
}

const BUBBLE_DURATION_MS = 8000;

export const ChatBubble = ({ playerId }: Props) => {
  // 셀렉터 구독: 이 플레이어의 메시지가 바뀔 때만 리렌더
  const lastMsg = useChatStore((state) => state.lastMessages[playerId]);
  const message = lastMsg?.message ?? "";
  const timestamp = lastMsg?.timestamp ?? 0;

  const [visible, setVisible] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!message) return;

    // 표시 시간이 이미 지난 메시지는 다시 띄우지 않음 (리마운트/재입장 대응)
    const remaining = BUBBLE_DURATION_MS - (Date.now() - timestamp);
    if (remaining <= 0) return;

    const showTimer = setTimeout(() => setVisible(true), 10);
    const hideTimer = setTimeout(() => {
      setVisible(false);
    }, remaining);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [message, timestamp]);

  if (!message) return null;

  return (
    <Html
      position={[0, 0.8, 0.6]}
      center
      distanceFactor={13}
      pointerEvents="none"
      zIndexRange={[18, 11]}
    >
      <AnimatePresence>
        {visible && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
            className="visitor-speech"
          >
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </Html>
  );
};
