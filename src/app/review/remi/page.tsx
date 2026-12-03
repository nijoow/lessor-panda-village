import { notFound } from 'next/navigation';
import { PlayerQualityReview } from '@/components/world/PlayerQualityReview';

export const dynamic = 'force-dynamic';

export default async function RemiReviewPage({ searchParams }: { searchParams: Promise<{ restart?: string }> }) {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <PlayerQualityReview character={(await searchParams).restart === "1" ? "remi-restart" : "remi"} />;
}
