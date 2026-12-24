import type {
  PersonalClubDiff,
  PersonalRecap,
} from '@/lib/api/imdb-lta-recap';
import { StatsCard } from '../../stats/_components/stats-card';
import { StatsTile } from '../../stats/_components/stats-tile';
import { RecapMovieLink } from './recap-movie-link';
import { RecapShareCard } from './recap-share-card';

function signed(n: number) {
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}`;
}

function DiffList({ items }: { items: PersonalClubDiff[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-zinc-400">Ninguna.</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.movie.id} className="flex items-center gap-3 text-sm">
          <div className="min-w-0 flex-1">
            <RecapMovieLink movie={item.movie} />
          </div>
          <span className="shrink-0 font-mono text-xs text-zinc-400">
            vos {item.score} · club {item.clubAverage.toFixed(1)} (
            {signed(item.diff)})
          </span>
        </li>
      ))}
    </ul>
  );
}

export function RecapPersonal({
  personal,
  memberName,
}: {
  personal: PersonalRecap;
  memberName: string;
}) {
  if (personal.scoredCount === 0 && personal.nominations.length === 0) {
    return (
      <StatsCard eyebrow="Tu temporada" title="Todavía no hay nada para mostrar">
        <p className="text-sm text-zinc-400">
          No puntuaste ninguna película esta temporada.
        </p>
      </StatsCard>
    );
  }

  return (
    <div className="space-y-6">
      <StatsCard eyebrow="Tu temporada" title="Tu resumen">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatsTile label="Puntuaste" value={personal.scoredCount} />
          <StatsTile
            label="Tu promedio"
            value={personal.myAverage?.toFixed(1) ?? '-'}
          />
          <StatsTile
            label="Promedio del club"
            value={personal.clubAverage?.toFixed(1) ?? '-'}
          />
          <StatsTile
            label="Con el club"
            value={personal.agreement?.phrase ?? 'Sin datos'}
          />
        </dl>
        {personal.agreement && (
          <p className="text-xs text-zinc-500">
            Diferencia promedio con el club: {personal.agreement.meanDifference.toFixed(2)} puntos.
          </p>
        )}
      </StatsCard>

      {personal.top3.length > 0 && (
        <StatsCard eyebrow="Tu temporada" title="Tu top 3">
          <ol className="space-y-2">
            {personal.top3.map(({ movie, score }, index) => (
              <li key={movie.id} className="flex items-center gap-3 text-sm">
                <span className="w-8 shrink-0 text-center font-black italic text-yellow-500">
                  #{index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <RecapMovieLink movie={movie} />
                </div>
                <span className="shrink-0 font-mono text-xs text-zinc-400">
                  {score}
                </span>
              </li>
            ))}
          </ol>
        </StatsCard>
      )}

      {(personal.aboveClub.length > 0 || personal.belowClub.length > 0) && (
        <StatsCard eyebrow="Tu temporada" title="Contra el club">
          <div className="space-y-4">
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-zinc-500">
                Donde fuiste más generoso
              </h3>
              <DiffList items={personal.aboveClub} />
            </div>
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-zinc-500">
                Donde fuiste más duro
              </h3>
              <DiffList items={personal.belowClub} />
            </div>
          </div>
        </StatsCard>
      )}

      {personal.nominations.length > 0 && (
        <StatsCard eyebrow="Tu temporada" title="Tus nominaciones">
          <ul className="space-y-2">
            {personal.nominations.map((n) => (
              <li key={n.movie.id} className="flex items-center gap-3 text-sm">
                <div className="min-w-0 flex-1">
                  <RecapMovieLink movie={n.movie} />
                </div>
                <span className="shrink-0 font-mono text-xs text-zinc-400">
                  {n.rank !== null
                    ? `#${n.rank} de ${n.of} · ${n.averageScore?.toFixed(2)}`
                    : 'Sin ranking (menos de 5 puntajes)'}
                </span>
              </li>
            ))}
          </ul>
        </StatsCard>
      )}

      <RecapShareCard
        memberName={memberName}
        scoredCount={personal.scoredCount}
        myAverage={personal.myAverage}
        clubAverage={personal.clubAverage}
        agreementPhrase={personal.agreement?.phrase ?? null}
        top3={personal.top3.map((t) => ({
          id: t.movie.id,
          title: t.movie.title,
          score: t.score,
        }))}
      />
    </div>
  );
}
