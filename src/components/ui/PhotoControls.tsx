"use client";

import { useEffect, useRef, useState } from "react";
import { PHOTO_VIEWS, type PhotoView } from "@/constants/world/photoViews";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { canSharePhoto, downloadPhoto, photoFilename } from "@/lib/villagePhoto";
import { usePhotoStore } from "@/stores/photoStore";

const closePhoto = () => usePhotoStore.getState().select(null);

export function PhotoControls({ view }: { view: PhotoView }) {
  const capture = usePhotoStore(s => s.capture);
  const waving = usePhotoStore(s => s.waving);
  const dialog = useDialogFocus(true, closePhoto);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function shoot() {
    if (!capture || pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const blob = await capture();
      if (usePhotoStore.getState().capture !== capture) return;
      const file = new File([blob], photoFilename(view), { type: "image/png" });
      if (window.matchMedia("(pointer: coarse), (max-width: 650px)").matches) {
        setPreview({ file, url: URL.createObjectURL(file) });
      } else {
        downloadPhoto(file);
        setMessage("PNG 다운로드를 시작했어.");
      }
    } catch {
      if (usePhotoStore.getState().capture === capture) setMessage("사진을 담지 못했어. 다시 찍어봐.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function share(file: File) {
    // A separate save tap retains transient user activation on iOS.
    try { await navigator.share({ files: [file] }); }
    catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setMessage("이미지를 길게 눌러 저장해.");
    }
  }

  return <div className="photo-controls hud-surface" role="dialog" aria-modal="true" aria-label="마을 사진첩" ref={dialog} tabIndex={-1}>
    {preview ? <>
      {/* A local Blob URL retains the original PNG for the system image menu. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview.url} alt={PHOTO_VIEWS[view].label + "에서 촬영한 마을 사진"} className="photo-preview" />
      <p>이미지를 길게 눌러 저장할 수 있어.</p>
      <div className="photo-actions">
        {canSharePhoto(preview.file) && <button type="button" onClick={() => void share(preview.file)}>공유·저장</button>}
        <a href={preview.url} download={preview.file.name}>PNG 다운로드</a>
        <button type="button" onClick={() => { setPreview(null); setMessage(""); }}>다시 찍기</button>
      </div>
    </> : <>
      <div className="photo-actions" role="group" aria-label="촬영 구도">
        {(Object.keys(PHOTO_VIEWS) as PhotoView[]).map(key =>
          <button type="button" key={key} aria-pressed={view === key} disabled={busy}
            onClick={() => { usePhotoStore.getState().select(key); setMessage(""); }}>
            {PHOTO_VIEWS[key].label}
          </button>)}
      </div>
      <p role="status">{waving ? "지금 레미가 손을 흔들어!" : "원하는 순간에 셔터를 눌러."}</p>
      <button className="photo-shutter" type="button" disabled={!capture || busy} onClick={() => void shoot()}>
        {busy ? "사진 담는 중" : "셔터 누르기"}
      </button>
    </>}
    {message && <p role="status">{message}</p>}
    <button type="button" onClick={closePhoto}>촬영 끝내기</button>
  </div>;
}
