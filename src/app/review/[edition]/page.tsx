import { notFound } from "next/navigation";
import { PlayerQualityReview } from "@/components/world/PlayerQualityReview";

export const dynamic = "force-dynamic";

const editions = ["canon", "portrait", "contour", "round", "studio", "turntable", "gesture", "polish"] as const;

interface ReviewPageProps {
  params: Promise<{ edition: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ReviewPage({ params, searchParams }: ReviewPageProps) {
  if (process.env.NODE_ENV !== "development") notFound();

  const [{ edition: slug }, { character, angle, pose }] = await Promise.all([params, searchParams]);
  const edition = editions.find((name) => name === slug);
  if (!edition) notFound();

  const allowQuarterView = edition !== "canon" && edition !== "portrait";
  const allowWavePose = edition === "gesture" || edition === "polish";
  return (
    <PlayerQualityReview
      edition={edition}
      character={character === "repa" || character === "remi" ? character : "pair"}
      initialView={allowQuarterView && angle === "quarter" ? "quarter" : "front"}
      waveStill={allowWavePose && pose === "wave"}
    />
  );
}
