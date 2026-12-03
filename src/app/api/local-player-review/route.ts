import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

const candidates: Record<string, string> = {
  "art": "neutral-v3-art.glb",
  "before": "20261116-motion/before.glb",
  "jointBefore": "20261116-joints/before.glb",
  "joints": "20261116-joints/candidate-2/repa-natural.glb",
  "loops-remi": "20261118-joint-loops/delivery/Remi.glb",
  "loops-repa": "20261118-joint-loops/delivery/Repa.glb",
  "mailbox": "mailbox-review.glb",
  "manual-arm": "20261116-manual/remi-manual.glb",
  "manual-arm-before": "20261116-limbs-rings/final/remi-rings.glb",
  "motion": "neutral-v2-motion.glb",
  "natural": "20261116-motion/final/repa-natural.glb",
  "original": "neutral-v2.glb",
  "plant": "plant-review.glb",
  "quality": "quality-review/repa-quality.glb",
  "remi": "20261116-limbs-rings/final/remi-rings.glb",
  "remi-source": "20261116-remi/final-boundary/remi-source.glb",
  "restart-remi": "20261118-remi-restart/final/remi.glb",
  "restart-remi-before": "20261118-remi-restart/base/remi-review.glb",
  "shelter": "shelter-review.glb",
  "silhouette-remi": "20261116-limbs-rings/final/remi-rings.glb",
  "silhouette-remi-before": "20261116-limbs-rings/inputs/remi-before.glb",
  "silhouette-repa": "20261116-limbs-rings/final/repa-rings.glb",
  "silhouette-repa-before": "20261116-limbs-rings/inputs/repa-before.glb",
  "tail-color": "neutral-v2-tail-color-finish.glb",
  "volume-v6": "repa-v6-motion.glb",
  "volume-v7": "repa-v7j-review.glb",
  "volume-v8": "repa-v8f-review.glb",
};

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  const asset = new URL(request.url).searchParams.get("asset") ?? "original";
  const master = asset === "repa-master" || asset === "remi-master";
  if (!master && !Object.hasOwn(candidates, asset)) return new Response(null, { status: 404 });

  const file = master
    ? path.join(process.cwd(), "assets/player/source/canon-studio-v1/masters", asset === "repa-master" ? "Repa.png" : "Remi.png")
    : path.join(process.cwd(), ".local-review", candidates[asset]);
  try {
    const bytes = await readFile(file);
    return new Response(bytes, {
      headers: { "Content-Type": master ? "image/png" : "model/gltf-binary", "Cache-Control": "no-store" },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return new Response(null, { status: 404 });
  }
}
