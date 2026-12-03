import { notFound } from 'next/navigation';
import { PlayerQualityReview } from '@/components/world/PlayerQualityReview';

export const dynamic = 'force-dynamic';

export default async function CharacterPairReviewPage({
  searchParams,
}: { searchParams: Promise<{ joints?: string }> }) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const { joints } = await searchParams;
  const character = joints === 'repa' || joints === 'remi' ? joints : 'pair';
  return <PlayerQualityReview character={character} edition={joints === 'pair' || character !== 'pair' ? 'joint-loops' : undefined} />;
}
