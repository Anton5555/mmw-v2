import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getImdbLtaPhase } from '@/lib/api/imdb-lta';
import {
  getCurrentTriviaGame,
  listTriviaScoreboard,
  listTriviaWinnerOptions,
} from '@/lib/api/imdb-lta-trivia';
import { getCurrentSession } from '@/lib/get-session';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';
import { ImdbLtaPhaseNav } from '../../_components/imdb-lta-phase-nav';
import { ImdbLtaTriviaPanel } from './_components/imdb-lta-trivia-panel';
import { toTriviaPanelGame } from './_components/to-trivia-panel-game';

// Trivia actions posted here crop with sharp and upload to Telegram, which can
// exceed Hobby's 10s default. A killed function never runs the catch that
// reverts the state already claimed in the DB.
export const maxDuration = 60;

export default function ImdbLtaTriviaPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto px-4 py-8"
          innerClassName="mx-auto max-w-5xl"
          tabs
          headerClassName="mb-8"
          titleClassName="h-14 sm:h-14 md:h-14"
          subtitleClassName="h-[60px] max-w-full sm:h-5"
        >
          <DetailSkeleton panels={['h-96']} />
        </PageSkeleton>
      }
    >
      <ImdbLtaTriviaPageContent />
    </Suspense>
  );
}

async function ImdbLtaTriviaPageContent() {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  if (session.user.role !== 'admin') {
    redirect('/imdb-lta');
  }

  const [phase, game, scoreboard, winners] = await Promise.all([
    getImdbLtaPhase(),
    getCurrentTriviaGame(),
    listTriviaScoreboard(),
    listTriviaWinnerOptions(),
  ]);

  const panelGame = game ? toTriviaPanelGame(game) : null;

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mx-auto max-w-5xl">
        <ImdbLtaPhaseNav
          phase={phase}
          currentPath="/imdb-lta/admin/trivia"
          isAdmin
        />

        <header className="mb-8">
          <p className="text-xs font-black uppercase tracking-widest text-yellow-400">
            Admin
          </p>
          <h1 className="mt-1 text-3xl font-black uppercase italic tracking-tight">
            Trivia
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Fotograma con revelación gradual al grupo de Telegram. Las pistas
            se escriben a mano. Una trivia a la vez.
          </p>
        </header>

        <ImdbLtaTriviaPanel
          game={panelGame}
          scoreboard={scoreboard}
          winners={winners}
        />
      </div>
    </div>
  );
}
