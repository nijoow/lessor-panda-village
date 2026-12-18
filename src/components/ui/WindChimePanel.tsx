"use client";

import { useEffect, useState } from "react";
import { hangingLeaves, isLeaf, LEAF_IDS, LEAVES, RECENT_LIMIT, type Leaf } from "@/domain/windChime";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { audio } from "@/lib/audio";
import { supabase } from "@/lib/supabase";
import { readChimeCache } from "@/lib/windChime";
import { useWindChimeStore } from "@/stores/windChimeStore";
import { createUuid } from "@/utils/uuid";

// Enable shared leaves only after the target database has the table and RLS.
const sharedChimes = process.env.NEXT_PUBLIC_WIND_CHIME_SHARING === "true";
const leafColumns = "id,leaf_id,created_at";
const button = "min-h-[44px] min-w-[44px] rounded-xl px-3 font-semibold";

export function WindChimePanel({ authenticated }: { authenticated: boolean }) {
  const open = useWindChimeStore(s => s.isOpen);
  const close = useWindChimeStore(s => s.close);
  const merge = useWindChimeStore(s => s.merge);
  const recent = useWindChimeStore(s => s.recent);
  const dialog = useDialogFocus(open, close);
  const [selected, select] = useState<Leaf>("bamboo");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { merge(readChimeCache()); }, [merge]);
  useEffect(() => {
    const client = supabase;
    if (!sharedChimes || !client) return;
    const controller = new AbortController();
    async function refresh(client: NonNullable<typeof supabase>) {
      const result = await client.from("wind_chime_leaves").select(leafColumns)
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .limit(RECENT_LIMIT).abortSignal(controller.signal);
      if (controller.signal.aborted || !result.data) return;
      merge(result.data.flatMap(row => isLeaf(row.leaf_id) && Number.isFinite(Date.parse(row.created_at))
        ? [{ id: row.id, leaf: row.leaf_id, time: Date.parse(row.created_at) }] : []));
    }
    void refresh(client).catch(() => { /* Keep the locally restored leaves. */ });
    return () => controller.abort();
  }, [open, merge, authenticated]);

  function ring() {
    const store = useWindChimeStore.getState();
    audio.ringWindChime(hangingLeaves(store.recent));
    store.strike();
  }

  async function hang() {
    const id = createUuid();
    merge([{ id, leaf: selected, time: Date.now() }]);
    ring();
    const label = LEAVES[selected].name;
    setMessage(label + " 장식을 이 기기에 달았어.");
    if (!sharedChimes || !supabase || !authenticated) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.from("wind_chime_leaves")
        .insert({ id, leaf_id: selected }).select(leafColumns).single();
      if (error || !data) {
        setMessage(label + " 장식을 이 기기에만 달았어. 마을에 저장하지 못했어.");
        return;
      }
      merge([{ id, leaf: selected, time: Date.parse(data.created_at) }]);
      setMessage(label + " 장식을 마을에 달았어.");
    } catch {
      setMessage(label + " 장식을 이 기기에 달았어. 마을 연결을 확인해 줘.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;
  return <div className="fixed inset-0 z-[75] grid place-items-center bg-black/35 p-4">
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="wind-chime-title" tabIndex={-1}
      className="max-h-full w-full max-w-sm overflow-y-auto rounded-3xl bg-[#fff9eb] p-5 text-[#493b32] shadow-xl">
      <div className="flex items-center justify-between">
        <h2 id="wind-chime-title" className="text-xl font-bold">처마 바람종</h2>
        <button type="button" className={button} onClick={close}>닫기</button>
      </div>
      <p className="mt-2 text-sm">달고 싶은 잎을 골라 봐. 처마에 걸린 잎들이 함께 울려.</p>
      <div className="my-4 grid grid-cols-2 gap-2">
        {LEAF_IDS.map(id => <button key={id} type="button" aria-pressed={selected === id} onClick={() => select(id)}
          className={button + " flex items-center justify-center gap-2 border border-[#c7b79c] aria-pressed:bg-[#e6eed4] aria-pressed:outline-2"}>
          <span aria-hidden="true" className="h-4 w-3 rounded-[80%_0]" style={{ background: LEAVES[id].color }} />
          {LEAVES[id].name}
        </button>)}
      </div>
      <p className="text-sm">걸린 장식 · {hangingLeaves(recent).map(id => LEAVES[id].name).join(" · ")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={button + " bg-[#476044] text-white"} type="button" disabled={saving} onClick={hang}>달고 톡 치기</button>
        <button className={button} type="button" onClick={() => { ring(); setMessage("바람종을 톡 쳤어."); }}>톡 치기</button>
      </div>
      <p role="status" className="mt-2 text-sm">{message}{audio.muted && " 마을 소리가 꺼져 있어."}</p>
    </div>
  </div>;
}
