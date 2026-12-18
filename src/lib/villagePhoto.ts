import type { PhotoView } from "@/constants/world/photoViews";

export function photoFilename(view: PhotoView, at = new Date()) {
  return `repa-village-${view}-${at.toISOString().replace(/[:.]/g, "-")}.png`;
}

export function downloadPhoto(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    // Give the browser time to consume the download before releasing its data.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function canSharePhoto(file: File) {
  try {
    return typeof navigator.share === "function" && !!navigator.canShare?.({ files: [file] });
  } catch { return false; }
}
