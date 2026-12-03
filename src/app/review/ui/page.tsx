import { notFound } from "next/navigation";
import { VillageUIReview } from "@/components/ui/VillageUIReview";
export const dynamic = "force-dynamic";
export default function UIReviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <VillageUIReview />;
}
