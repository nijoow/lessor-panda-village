import { usePlaceStore } from "@/stores/placeStore";
import { receiveGreeting } from "@/runtime/residentGreetings";
import { villageNow } from "@/runtime/villageClock";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";
import { WorldTransport } from "@/lib/multiplayer/WorldTransport";
import { useChatStore } from "@/stores/chatStore";

export const useMultiplayer = (
  nickname: string | null,
  worldKey: string | null,
  myId: string | null,
  retryKey = 0,
) => {
  const transport = useMemo(
    () =>
      new WorldTransport(
        supabase,
        nickname && worldKey && myId ? { id: myId, nickname, worldKey } : null,
        {
          addMessage: (message) => useChatStore.getState().addMessage(message),
          removePlayer: (id) => useChatStore.getState().removePlayer(id),
          greeting: receiveGreeting,
          reset: () => useChatStore.getState().reset(),
        },
        Date.now,
        villageNow,
      ),
    [nickname, worldKey, myId],
  );
  const snapshot = useSyncExternalStore(
    transport.subscribe,
    transport.getSnapshot,
    transport.getSnapshot,
  );
  useEffect(() => {
    const syncPlace = () => {
      const { placeId, arrival } = usePlaceStore.getState();
      transport.setPlace(placeId, arrival);
    };
    syncPlace();
    const unsubscribe = usePlaceStore.subscribe(syncPlace);
    transport.activate();
    return () => { unsubscribe(); transport.deactivate(); };
  }, [transport, retryKey]);
  return {
    ...snapshot,
    getPlayerData: transport.getPlayerData,
    broadcastMove: transport.broadcastMove,
    broadcastGreeting: transport.broadcastGreeting,
    broadcastChat: transport.broadcastChat,
    broadcastGuestbook: transport.broadcastGuestbook,
  };
};
