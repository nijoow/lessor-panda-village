import { notFound } from "next/navigation";
import { PlayerQualityReview } from "@/components/world/PlayerQualityReview";

export const dynamic = "force-dynamic";

export default async function GaitPage({ searchParams }: {
  searchParams: Promise<{ character?: string; action?: string; angle?: string; detail?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { character, action, angle, detail } = await searchParams;
  const motion = action === "walk" || action === "run" ? action : "idle";
  const view = angle === "side" || angle === "quarter" || angle === "front" ? angle : motion === "idle" ? "front" : "side";
  const edition =
    detail === 'v9.2' || detail === 'finish'
      ? 'finish'
      : detail === 'shoulders'
        ? 'shoulders'
        : 'gait';
  return <PlayerQualityReview edition={edition} initialAction={motion} initialView={view}
    character={character === "repa" || character === "remi" ? character : "pair"} />;
}
