import {
  getBonusNominationWindow,
  getMyBonusNominationState,
} from '@/lib/api/imdb-lta-bonus';
import { BonusNominationPanel } from './bonus-nomination-panel';

/**
 * Member view of the bonus nomination window. Renders nothing for people who
 * did not nominate in phase 1, and nothing once the window is inactive or
 * closed unless they already have a locked pick to show.
 */
export async function BonusNominationSection({ userId }: { userId: string }) {
  const window = await getBonusNominationWindow();
  if (window.status === 'inactive') return null;

  const state = await getMyBonusNominationState(userId);
  if (!state.eligible) return null;

  if (state.bonusMovie) {
    const movie = state.bonusMovie;
    return (
      <BonusNominationPanel
        mode="locked"
        movie={{
          id: movie.id,
          title: movie.title,
          originalTitle: movie.originalTitle,
          releaseDate: movie.releaseDate.toISOString(),
          posterUrl: movie.posterUrl,
          imdbId: movie.imdbId,
        }}
      />
    );
  }

  if (window.status === 'open') {
    return (
      <BonusNominationPanel mode="pick" endsAt={window.endsAt!.toISOString()} />
    );
  }

  if (window.status === 'expired') {
    return <BonusNominationPanel mode="expired" />;
  }

  return null;
}
