import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { YearTopPickType } from '@generated/prisma/client';
import { Badge } from '@/components/ui/badge';
import {
  presentOscarRows,
  type MemberProfile,
} from '@/lib/api/member-profile';
import { posterSrc } from '@/lib/poster-src';

const YEAR_TOP_LABEL: Record<YearTopPickType, string> = {
  TOP_10: 'Top 10',
  BEST_SEEN: 'Mejores vistas',
  WORST_3: 'Peores 3',
};

const YEAR_TOP_ROUTE: Record<YearTopPickType, string> = {
  TOP_10: 'top-10',
  BEST_SEEN: 'best-seen',
  WORST_3: 'worst-3',
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-10 space-y-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Poster({
  src,
  title,
  href,
}: {
  src: string;
  title: string;
  href?: string;
}) {
  const image = (
    <div className="relative aspect-[2/3] overflow-hidden rounded-sm bg-muted ring-1 ring-border">
      {src && (
        <Image
          src={posterSrc(src, 'w185')}
          alt={title}
          fill
          sizes="(max-width: 768px) 30vw, 140px"
          className="object-cover"
        />
      )}
    </div>
  );
  return href ? (
    <Link href={href} aria-label={title} className="block">
      {image}
    </Link>
  ) : (
    image
  );
}

export function MemberSections({
  profile,
  isOwn,
  now,
}: {
  profile: MemberProfile;
  isOwn: boolean;
  now: Date;
}) {
  const { mam, yearTops, lists, trivia, ltaNominations } = profile;
  const oscars = presentOscarRows(profile.oscars, now);
  const hasLists = lists.owned.length > 0 || lists.contributed.length > 0;

  const hasAnything =
    (mam !== null && (mam.chosen > 0 || mam.mentions > 0)) ||
    yearTops.length > 0 ||
    hasLists ||
    oscars.length > 0 ||
    trivia.length > 0 ||
    (ltaNominations?.length ?? 0) > 0;

  if (!hasAnything) {
    return isOwn ? (
      <p className="text-muted-foreground">
        Todavía no hay nada tuyo por acá. Marcá películas como vistas o sumá una
        a una lista abierta.
      </p>
    ) : null;
  }

  return (
    <>
      {mam && (mam.chosen > 0 || mam.mentions > 0) && (
        <Section title="MAM">
          <p className="text-sm text-muted-foreground">
            {mam.chosen} elegidas · {mam.top} top · {mam.mentions} menciones
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))] gap-4">
            {mam.picks.map((pick) => (
              <div key={pick.movieId} className="space-y-1.5">
                <Poster
                  src={pick.posterUrl}
                  title={pick.title}
                  href={`/mam/movie/${pick.movieId}`}
                />
                {pick.reviewExcerpt && (
                  <p className="text-xs text-muted-foreground">
                    {pick.reviewExcerpt}
                  </p>
                )}
              </div>
            ))}
          </div>
          <Link
            href={`/mam/participant/${mam.slug}`}
            className="inline-block text-sm text-primary hover:underline"
          >
            Ver todas
          </Link>
        </Section>
      )}

      {yearTops.length > 0 && (
        <Section title="Top del Año">
          {yearTops.map((entry) => (
            <div key={entry.year} className="space-y-4">
              <h3 className="text-lg font-medium">{entry.year}</h3>
              {entry.groups.map((group) => {
                const linkable =
                  group.type !== 'BEST_SEEN' || entry.year === 2025;
                const href = `/year-tops/${YEAR_TOP_ROUTE[group.type]}?year=${entry.year}&participants=${entry.participantSlug}`;
                return (
                  <div key={group.type} className="space-y-2">
                    <p className="text-sm font-medium text-muted-foreground">
                      {linkable ? (
                        <Link href={href} className="hover:underline">
                          {YEAR_TOP_LABEL[group.type]}
                        </Link>
                      ) : (
                        YEAR_TOP_LABEL[group.type]
                      )}
                    </p>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,6.5rem),1fr))] gap-3">
                      {group.picks.map((pick) => (
                        <div key={pick.movieId} className="relative">
                          <Poster
                            src={pick.posterUrl}
                            title={pick.title}
                            href={`/year-tops/movie/${pick.movieId}`}
                          />
                          {pick.isTopPosition && (
                            <Badge className="absolute left-1 top-1">#1</Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </Section>
      )}

      {hasLists && (
        <Section title="Listas">
          {lists.owned.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-muted-foreground">
                Sus listas
              </h3>
              <ul className="space-y-2">
                {lists.owned.map((list) => (
                  <li key={list.id} className="flex items-center gap-2">
                    <Link href={`/lists/${list.id}`} className="hover:underline">
                      {list.name}
                    </Link>
                    {list.status === 'OPEN' && <Badge>Abierta</Badge>}
                    {list.status === 'CLOSED' && <Badge>En revisión</Badge>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {lists.contributed.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-muted-foreground">
                Aportó a
              </h3>
              <ul className="space-y-2">
                {lists.contributed.map((list) => (
                  <li key={list.id} className="flex items-center gap-2">
                    <Link href={`/lists/${list.id}`} className="hover:underline">
                      {list.name}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {list.count} películas
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>
      )}

      {oscars.length > 0 && (
        <Section title="Oscalos">
          <ul className="space-y-2">
            {oscars.map((row) => (
              <li key={row.year} className="flex items-center gap-2">
                {row.closed ? (
                  <>
                    <Link href="/oscars/results" className="hover:underline">
                      {row.year} · {row.score}/{row.categoriesWithWinner} ·
                      puesto {row.rank}
                    </Link>
                    {row.isWinner && <Badge>Ganador</Badge>}
                  </>
                ) : (
                  <span>{row.year} · Votó</span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {trivia.length > 0 && (
        <Section title="Trivia">
          <p className="text-sm text-muted-foreground">
            Ganó {trivia.length} trivias
          </p>
          <ul className="space-y-1">
            {trivia.map((game) => (
              <li key={game.number}>
                #{game.number} · {game.movieTitle}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {ltaNominations && ltaNominations.length > 0 && (
        <Section
          title={`IMDB LTA · ${isOwn ? 'tus' : 'sus'} nominaciones`}
        >
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,6.5rem),1fr))] gap-3">
            {ltaNominations.map((movie) => (
              <Poster
                key={movie.movieId}
                src={movie.posterUrl}
                title={movie.title}
              />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
