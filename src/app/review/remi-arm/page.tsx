import { notFound } from 'next/navigation';
import { PlayerQualityReview } from '@/components/world/PlayerQualityReview';

export const dynamic = 'force-dynamic';

export default function RemiArmReviewPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <PlayerQualityReview character="remi-arm" />;
}
