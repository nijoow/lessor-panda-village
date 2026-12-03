import { notFound } from "next/navigation";
import { PlayerModelReview } from "@/components/world/PlayerModelReview";

export const dynamic = "force-dynamic";
export default function PlayerReviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <PlayerModelReview />;
}
