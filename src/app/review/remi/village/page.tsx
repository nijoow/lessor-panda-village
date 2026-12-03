import { notFound } from 'next/navigation';
import { VillageMotionReview } from '@/components/world/VillageMotionReview';

export const dynamic = 'force-dynamic';

export default function RemiVillageReviewPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <VillageMotionReview initialModel="remi-review" />;
}
