import { AppImage } from '@/components/ui/app-image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { YearTopPickType } from '@generated/prisma/client';
import { Badge } from '@/components/ui/badge';
import { presentOscarRows, type MemberProfile } from '@/lib/api/member-profile';
import type { getSeenProgress } from '@/lib/api/movie-seen';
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

export type MemberSeen = Awaited<ReturnType<typeof getSeenProgress>>;

/**
 * A card with a header that folds it. Native <details>, so it works without
 * client JS and keeps the page a server component.
 */
export function SectionCard({
  eyebrow,
  title,
  meta,
  defaultOpen = true,
  children,
}: {
  eyebrow: string;
  title: string;
  meta?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details
      open={defaultOpen}
      className="group rounded-3xl border border-border bg-zinc-950/60">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-3xl px-5 py-4 sm:px-6 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-xs font-bold text-yellow-400">{eyebrow}</p>
          <h2 className="text-lg font-black uppercase italic tracking-tight text-zinc-100">
            {title}
          </h2>
          {meta && (
            <p className="text-xs font-medium tabular-nums text-zinc-400 sm:hidden">
              {meta}
            </p>
          )}
        </div>
        {meta && (
          <span className="hidden shrink-0 text-xs font-medium tabular-nums text-zinc-400 sm:inline">
            {meta}
          </span>
        )}
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 text-zinc-500 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-4 border-t border-border/60 px-5 pb-5 pt-4 sm:px-6">
        {children}
      </div>
    </details>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-zinc-900/80 px-3 py-2.5">
      <dt className="text-xs font-bold text-zinc-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-100">
        {value}
      </dd>
    </div>
  );
}

/** Counts only: no movie lists, no comparisons with other members. */
function SeenBlock({ seen, isOwn }: { seen: MemberSeen; isOwn: boolean }) {
  // Ties on the dense rank can make the top more than 100 movies (same
  // wording as the MAM header).
  const topLabel =
    seen.mamTop.total === 100 ? 'del top MAM' : 'del top 100 MAM';
  return (
    <section
      aria-label="Vistas"
      className="space-y-3 rounded-3xl border border-border bg-zinc-950/60 px-5 py-4 sm:px-6">
      <div className="space-y-0.5">
        <p className="text-xs font-bold text-yellow-400">Seguimiento</p>
        <h2 className="text-lg font-black uppercase italic tracking-tight text-zinc-100">
          Vistas
        </h2>
      </div>
      <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
        <StatTile
          label="Top MAM"
          value={`${isOwn ? 'Viste' : 'Vio'} ${seen.mamTop.seen} de las ${seen.mamTop.total} ${topLabel}`}
        />
        <StatTile label="MAM" value={`${seen.mam.seen} en todo MAM`} />
      </dl>
    </section>
  );
}

export function Poster({
  src,
  title,
  href,
  sizes = '9rem',
}: {
  src: string;
  title: string;
  href?: string;
  sizes?: string;
}) {
  const image = (
    <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-muted ring-1 ring-border transition-[box-shadow] hover:ring-yellow-400/60">
      {src && (
        <AppImage
          src={posterSrc(src)}
          alt={title}
          fill
          sizes={sizes}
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

/** One horizontal, scroll-snapping row instead of a tall grid. */
export function PosterRow({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6 [scrollbar-width:thin]">
      {children}
    </div>
  );
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export function MemberSections({
  profile,
  memberId,
  seen,
  isOwn,
  hasFavorites = false,
  now,
}: {
  profile: MemberProfile;
  memberId: string;
  seen: MemberSeen;
  isOwn: boolean;
  /** Favourites show above these sections, so the page is not empty. */
  hasFavorites?: boolean;
  now: Date;
}) {
  const { mam, yearTops, lists, trivia, ltaNominations } = profile;
  const oscars = presentOscarRows(profile.oscars, now);
  const hasLists = lists.owned.length > 0 || lists.contributed.length > 0;
  const hasMam = mam !== null && (mam.chosen > 0 || mam.mentions > 0);
  const hasNominations = (ltaNominations?.length ?? 0) > 0;

  const hasSeen = seen.all > 0;

  const hasMain = hasMam || yearTops.length > 0 || hasNominations;
  const hasSide =
    hasSeen || hasLists || oscars.length > 0 || trivia.length > 0;

  if (!hasMain && !hasSide) {
    return isOwn && !hasFavorites ? (
      <p className="rounded-3xl border border-border bg-zinc-950/60 p-6 text-sm text-zinc-400">
        Todavía no hay nada tuyo por acá. Marcá películas como vistas o sumá una
        a una lista abierta.
      </p>
    ) : null;
  }

  const main = (
    <>
      {mam && hasMam && (
        <SectionCard
          eyebrow="Míralas Antes de Morir"
          title="MAM"
          meta={`${plural(mam.chosen, 'elegida', 'elegidas')} · ${mam.top} top · ${plural(mam.mentions, 'mención', 'menciones')}`}>
          <PosterRow>
            {mam.picks.map((pick) => (
              <div key={pick.movieId} className="w-36 shrink-0 snap-start space-y-2">
                <Poster
                  src={pick.posterUrl}
                  title={pick.title}
                  href={`/mam/movie/${pick.movieId}`}
                />
                {pick.isTop && <Badge variant="secondary">Top</Badge>}
                {pick.reviewExcerpt && (
                  <p className="line-clamp-4 text-xs leading-relaxed text-zinc-400">
                    {pick.reviewExcerpt}
                  </p>
                )}
              </div>
            ))}
          </PosterRow>
          <Link
            href={`/mam/participant/${mam.slug}`}
            className="inline-block text-sm font-medium text-yellow-400 hover:text-yellow-300">
            Ver todas las elegidas
          </Link>
        </SectionCard>
      )}

      {yearTops.length > 0 && (
        <SectionCard
          eyebrow="Listas anuales"
          title="Top del Año"
          meta={plural(yearTops.length, 'año', 'años')}>
          <div className="divide-y divide-border/60">
            {yearTops.map((entry, index) => (
              // Only the newest year starts open; older ones fold away.
              <details
                key={entry.year}
                open={index === 0}
                className="group/year py-3 first:pt-0 last:pb-0">
                <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                  <span className="text-base font-bold tabular-nums text-zinc-100">
                    {entry.year}
                  </span>
                  <span className="flex-1 text-xs text-zinc-500">
                    {entry.groups
                      .map((g) => YEAR_TOP_LABEL[g.type])
                      .join(' · ')}
                  </span>
                  <ChevronDown
                    aria-hidden
                    className="size-4 text-zinc-500 transition-transform group-open/year:rotate-180"
                  />
                </summary>
                <div className="mt-3 space-y-4">
                  {entry.groups.map((group) => {
                    const linkable =
                      group.type !== 'BEST_SEEN' || entry.year === 2025;
                    const href = `/year-tops/${YEAR_TOP_ROUTE[group.type]}?year=${entry.year}&participants=${entry.participantSlug}`;
                    return (
                      <div key={group.type} className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wide text-zinc-400">
                          {linkable ? (
                            <Link href={href} className="hover:text-zinc-200">
                              {YEAR_TOP_LABEL[group.type]}
                            </Link>
                          ) : (
                            YEAR_TOP_LABEL[group.type]
                          )}
                        </p>
                        <PosterRow>
                          {group.picks.map((pick) => (
                            <div
                              key={pick.movieId}
                              className="relative w-24 shrink-0 snap-start">
                              <Poster
                                src={pick.posterUrl}
                                title={pick.title}
                                href={`/year-tops/movie/${pick.movieId}`}
                                sizes="6rem"
                              />
                              {pick.isTopPosition && (
                                <Badge className="absolute left-1 top-1">
                                  #1
                                </Badge>
                              )}
                            </div>
                          ))}
                        </PosterRow>
                      </div>
                    );
                  })}
                </div>
              </details>
            ))}
          </div>
        </SectionCard>
      )}

      {ltaNominations && hasNominations && (
        <SectionCard
          eyebrow="IMDB LTA"
          title={`${isOwn ? 'Tus' : 'Sus'} nominaciones`}
          meta={plural(ltaNominations.length, 'película', 'películas')}>
          <PosterRow>
            {ltaNominations.map((movie) => (
              <div key={movie.movieId} className="w-24 shrink-0 snap-start">
                <Poster src={movie.posterUrl} title={movie.title} sizes="6rem" />
              </div>
            ))}
          </PosterRow>
        </SectionCard>
      )}
    </>
  );

  const side = (
    <>
      {hasSeen && <SeenBlock seen={seen} isOwn={isOwn} />}

      {oscars.length > 0 && (
        <SectionCard
          eyebrow="Prode de los Oscar"
          title="Oscalos"
          meta={plural(oscars.length, 'edición', 'ediciones')}>
          <ul className="divide-y divide-border/60">
            {oscars.map((row) => (
              <li
                key={row.year}
                className="flex items-center gap-3 py-2 text-sm first:pt-0 last:pb-0">
                {row.closed ? (
                  <>
                    <Link
                      href={`/oscars/archivo/${row.year}?miembro=${encodeURIComponent(memberId)}`}
                      className="flex-1 tabular-nums text-zinc-300 hover:text-yellow-300">
                      {row.year} · {row.score}/{row.categoriesWithWinner} ·
                      puesto {row.rank}
                    </Link>
                    {row.isWinner && <Badge>Ganador</Badge>}
                  </>
                ) : (
                  <span className="flex-1 text-zinc-400">
                    {row.year} · Votó
                  </span>
                )}
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      {trivia.length > 0 && (
        <SectionCard
          eyebrow="IMDB LTA"
          title="Trivia"
          meta={`Ganó ${plural(trivia.length, 'trivia', 'trivias')}`}>
          <ul className="space-y-1.5 text-sm">
            {trivia.map((game) => (
              <li key={game.number} className="flex gap-2">
                <span className="tabular-nums text-zinc-500">
                  #{game.number}
                </span>
                <span className="text-zinc-200">{game.movieTitle}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      {hasLists && (
        <SectionCard
          eyebrow="Colaborativas"
          title="Listas"
          meta={plural(
            lists.owned.length + lists.contributed.length,
            'lista',
            'listas'
          )}>
          {lists.owned.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-400">
                Sus listas
              </h3>
              <ul className="space-y-1.5 text-sm">
                {lists.owned.map((list) => (
                  <li key={list.id} className="flex items-center gap-2">
                    <Link
                      href={`/lists/${list.id}`}
                      className="min-w-0 flex-1 truncate text-zinc-200 hover:text-yellow-300">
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
              <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-400">
                Aportó a
              </h3>
              <ul className="space-y-1.5 text-sm">
                {lists.contributed.map((list) => (
                  <li key={list.id} className="flex items-center gap-2">
                    <Link
                      href={`/lists/${list.id}`}
                      className="min-w-0 flex-1 truncate text-zinc-200 hover:text-yellow-300">
                      {list.name}
                    </Link>
                    <span className="shrink-0 text-xs tabular-nums text-zinc-500">
                      {plural(list.count, 'película', 'películas')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </SectionCard>
      )}
    </>
  );

  // Two columns on wide screens: the poster-heavy sections on the left, the
  // short lists on the right. One column (side first) on phones.
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      {hasSide && (
        <div className="space-y-4 lg:order-2">{side}</div>
      )}
      {hasMain && (
        <div className="min-w-0 space-y-4 lg:order-1">{main}</div>
      )}
    </div>
  );
}
