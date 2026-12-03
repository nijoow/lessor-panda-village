import { notFound } from 'next/navigation';
import { PlayerQualityReview } from '@/components/world/PlayerQualityReview';

export const dynamic = 'force-dynamic';

interface SearchParams {
  character?: string;
  action?: string;
  angle?: string;
  pose?: string;
}

interface Props {
  searchParams: Promise<SearchParams>;
}

const FinishPage = async ({ searchParams }: Props) => {
  if (process.env.NODE_ENV !== 'development') notFound();
  const { character, action, angle, pose } = await searchParams;
  const motion = action === 'walk' || action === 'run' ? action : 'idle';
  const view =
    angle === 'side' || angle === 'quarter' || angle === 'front'
      ? angle
      : motion === 'idle'
        ? 'front'
        : 'side';
  return (
    <PlayerQualityReview
      edition='finish'
      waveStill={pose === 'wave'}
      initialAction={motion}
      initialView={view}
      character={character === 'repa' || character === 'remi' ? character : 'pair'}
    />
  );
};

export default FinishPage;
