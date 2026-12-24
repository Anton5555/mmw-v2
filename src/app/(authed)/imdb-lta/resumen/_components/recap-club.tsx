import type { ReactNode } from 'react';
import { Bookmark, Eye, Zap } from 'lucide-react';
import type { ClubRecap, RecapMovie } from '@/lib/api/imdb-lta-recap';
import { StatsCard } from '../../stats/_components/stats-card';
import { StatsTile } from '../../stats/_components/stats-tile';
import { RecapMovieLink } from './recap-movie-link';

function Row({
  lead,
  movie,
  trailing,
}: {
  lead: ReactNode;
  movie: { id: number; title: string };
  trailing: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 text-sm">
      <span className="w-8 shrink-0 text-center font-black italic text-yellow-500">
        {lead}
      </span>
      <div className="min-w-0 flex-1">
        <RecapMovieLink movie={movie} />
      </div>
      <span className="shrink-0 font-mono text-xs text-zinc-400">
        {trailing}
      </span>
    </li>
  );
}

function ranked(movies: RecapMovie[], offset = 0) {
  return movies.map((movie, index) => (
    <Row
      key={movie.id}
      lead={`#${offset + index + 1}`}
      movie={movie}
      trailing={`${movie.averageScore.toFixed(2)} · ${movie.ratingCount} puntajes`}
    />
  ));
}

export function RecapClub({ club }: { club: ClubRecap }) {
  const rest = club.top10.slice(club.podium.length);

  return (
    <div className="space-y-6">
      <StatsCard eyebrow="El club" title="Podio">
        {club.podium.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Ninguna película llegó a 5 puntajes.
          </p>
        ) : (
          <>
            <ol className="space-y-2">{ranked(club.podium)}</ol>
            {rest.length > 0 && (
              <ol className="space-y-2 border-t border-border/60 pt-3">
                {ranked(rest, club.podium.length)}
              </ol>
            )}
          </>
        )}
      </StatsCard>

      {club.mostWatched.length > 0 && (
        <StatsCard eyebrow="El club" title="Las más vistas">
          <ul className="space-y-2">
            {club.mostWatched.map((movie) => (
              <Row
                key={movie.id}
                lead={<Eye className="mx-auto size-4" aria-hidden />}
                movie={movie}
                trailing={`${movie.ratingCount} puntajes`}
              />
            ))}
          </ul>
        </StatsCard>
      )}

      {club.mostDivisive.length > 0 && (
        <StatsCard eyebrow="El club" title="Las que más dividieron">
          <ul className="space-y-2">
            {club.mostDivisive.map(({ movie, spread }) => (
              <Row
                key={movie.id}
                lead={<Zap className="mx-auto size-4" aria-hidden />}
                movie={movie}
                trailing={`desvío ${spread.toFixed(2)}`}
              />
            ))}
          </ul>
        </StatsCard>
      )}

      {club.mostWanted.length > 0 && (
        <StatsCard eyebrow="El club" title="Las más queridas en Quiero ver">
          <ul className="space-y-2">
            {club.mostWanted.map(({ movie, count }) => (
              <Row
                key={movie.id}
                lead={<Bookmark className="mx-auto size-4" aria-hidden />}
                movie={movie}
                trailing={`${count} ${count === 1 ? 'persona' : 'personas'}`}
              />
            ))}
          </ul>
        </StatsCard>
      )}

      <StatsCard eyebrow="El club" title="La temporada en números">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatsTile label="Lotes" value={club.totals.lotes} />
          <StatsTile label="Películas" value={club.totals.movies} />
          <StatsTile label="Puntajes" value={club.totals.ratings} />
          <StatsTile label="Participantes" value={club.totals.raters} />
        </dl>
        {club.seasonAverage !== null && (
          <p className="text-xs text-zinc-500">
            Promedio general del club: {club.seasonAverage.toFixed(1)}
          </p>
        )}
      </StatsCard>
    </div>
  );
}
