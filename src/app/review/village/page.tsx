import { notFound } from "next/navigation";
import { VillageMotionReview } from "@/components/world/VillageMotionReview";
export const dynamic = "force-dynamic";
export default async function VillageReviewPage({ searchParams }: { searchParams: Promise<{ joints?: string; canon?: string; portrait?: string; contour?: string; round?: string; studio?: string; turntable?: string; gesture?: string; polish?: string; gait?: string; shoulders?: string; finish?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { joints, canon, portrait, contour, round, studio, turntable, gesture, polish, gait, shoulders, finish } = await searchParams;
  if (finish === "repa" || finish === "remi") return <VillageMotionReview initialModel={finish === "repa" ? "finish-repa" : "finish-remi"} />;
  if (shoulders === "repa" || shoulders === "remi") return <VillageMotionReview initialModel={shoulders === "repa" ? "shoulders-repa" : "shoulders-remi"} />;
  if (gait === "repa" || gait === "remi") return <VillageMotionReview initialModel={gait === "repa" ? "gait-repa" : "gait-remi"} />;
  if (polish === "repa" || polish === "remi") return <VillageMotionReview initialModel={polish === "repa" ? "polish-repa" : "polish-remi"} />;
  if (gesture === "repa" || gesture === "remi") return <VillageMotionReview initialModel={gesture === "repa" ? "gesture-repa" : "gesture-remi"} />;
  if (turntable === "repa" || turntable === "remi") return <VillageMotionReview initialModel={turntable === "repa" ? "turntable-repa" : "turntable-remi"} />;
  if (studio === "repa" || studio === "remi") return <VillageMotionReview initialModel={studio === "repa" ? "studio-repa" : "studio-remi"} />;
  if (round === "repa" || round === "remi") return <VillageMotionReview initialModel={round === "repa" ? "round-repa" : "round-remi"} />;
  if (contour === "repa" || contour === "remi") return <VillageMotionReview initialModel={contour === "repa" ? "contour-repa" : "contour-remi"} />;
  if (portrait === "repa" || portrait === "remi") return <VillageMotionReview initialModel={portrait === "repa" ? "portrait-repa" : "portrait-remi"} />;
  if (canon === "repa" || canon === "remi") return <VillageMotionReview initialModel={canon === "repa" ? "canon-repa" : "canon-remi"} />;
  return <VillageMotionReview initialModel={joints === "remi" ? "loops-remi" : joints === "repa" ? "loops-repa" : "repa-quality"} />;
}
