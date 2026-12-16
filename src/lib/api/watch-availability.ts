import { cacheLife, cacheTag } from 'next/cache';
import type { Prisma, WatchOfferKind } from '@generated/prisma/client';
import { prisma } from '@/lib/db';
import { getRegionWatchProviders, type TMDBRegionProvider } from '@/lib/tmdb';
import { DEFAULT_WATCH_COUNTRY } from '@/lib/watch-countries';

type WatchScope = 'pais' | 'servicios';

/** Cards per page in each ¿Qué veo hoy? section. */
const QUE_VEO_PAGE_SIZE = 24;
const QUE_VEO_MAX_PAGE = 20;
const clampPage = (page: number) =>
  Math.min(Math.max(Math.trunc(page) || 1, 1), QUE_VEO_MAX_PAGE);

/** Offers that count as "available". Rent never does; buying is not stored. */
const AVAILABLE_KINDS: WatchOfferKind[] = ['FLATRATE', 'FREE', 'ADS'];

export type AvailabilityArgs = {
  country: string;
  providerIds: number[];
  scope: WatchScope;
};

/** The offers that make a movie available for this member. */
function offerWhere({
  country,
  providerIds,
  scope,
}: AvailabilityArgs): Prisma.MovieWatchOfferWhereInput {
  if (scope === 'servicios' && providerIds.length > 0) {
    return {
      country,
      OR: [
        { kind: 'FLATRATE', providerId: { in: providerIds } },
        { kind: { in: ['FREE', 'ADS'] } },
      ],
    };
  }
  return { country, kind: { in: AVAILABLE_KINDS } };
}

export function availabilityWhere(args: AvailabilityArgs): Prisma.MovieWhereInput {
  return { watchOffers: { some: offerWhere(args) } };
}

/** The signed-in member's country (null = AR) and picked services. Not cached: one row. */
export async function getUserWatchPrefs(
  userId: string
): Promise<{ country: string; providerIds: number[] }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { watchCountry: true, streamingProviderIds: true },
  });
  return {
    country: user?.watchCountry?.trim().toUpperCase() || DEFAULT_WATCH_COUNTRY,
    providerIds: user?.streamingProviderIds ?? [],
  };
}

export type StreamingProviderOption = {
  id: number;
  name: string;
  logoPath: string | null;
  movieCount: number;
};

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'es');

/**
 * Providers that carry club movies come first (most movies first, then name);
 * every other TMDB provider follows by TMDB's priority for the country.
 * A provider in both sources appears once, with the stored name and logo.
 */
export function orderProviderOptions(
  stored: StreamingProviderOption[],
  tmdb: TMDBRegionProvider[],
  country: string
): StreamingProviderOption[] {
  const withMovies = stored
    .filter((p) => p.movieCount > 0)
    .toSorted((a, b) => b.movieCount - a.movieCount || byName(a, b));
  const known = new Set(withMovies.map((p) => p.id));

  const priority = (p: TMDBRegionProvider) =>
    p.display_priorities?.[country] ?? p.display_priority ?? 999;

  const rest = tmdb
    .filter((p) => !known.has(p.provider_id))
    .map((p) => ({ ...p, name: p.provider_name }))
    .toSorted((a, b) => priority(a) - priority(b) || byName(a, b))
    .map<StreamingProviderOption>((p) => ({
      id: p.provider_id,
      name: p.provider_name,
      logoPath: p.logo_path,
      movieCount: 0,
    }));

  return [...withMovies, ...rest];
}

async function getStoredProviderCounts(
  country: string
): Promise<StreamingProviderOption[]> {
  'use cache';
  cacheTag('watch-providers');
  cacheLife('days');

  const groups = await prisma.movieWatchOffer.groupBy({
    by: ['providerId'],
    where: { country, kind: 'FLATRATE' },
    _count: { _all: true },
  });
  if (groups.length === 0) return [];

  const providers = await prisma.watchProvider.findMany({
    where: { id: { in: groups.map((g) => g.providerId) } },
  });
  const byId = new Map(providers.map((p) => [p.id, p]));

  return groups.flatMap((g) => {
    const provider = byId.get(g.providerId);
    return provider
      ? [
          {
            id: provider.id,
            name: provider.name,
            logoPath: provider.logoPath,
            movieCount: g._count._all,
          },
        ]
      : [];
  });
}

/**
 * Services a member can pick in a country. `tmdbAvailable` is false when TMDB's
 * list could not be loaded (the options are then the stored ones only).
 */
export async function getStreamingProviderOptions(
  country: string
): Promise<{ options: StreamingProviderOption[]; tmdbAvailable: boolean }> {
  const [stored, tmdb] = await Promise.all([
    getStoredProviderCounts(country),
    getRegionWatchProviders(country),
  ]);
  return {
    options: orderProviderOptions(stored, tmdb ?? [], country),
    tmdbAvailable: tmdb !== null,
  };
}

export type QueVeoMovie = {
  id: number;
  title: string;
  originalTitle: string;
  originalLanguage: string;
  posterUrl: string;
  releaseYear: number;
  /** The services that make this movie qualify (not every offer). */
  providers: { id: number; name: string; logoPath: string | null }[];
};

export type QueVeoSection = { movies: QueVeoMovie[]; total: number };

function cardSelect(args: AvailabilityArgs) {
  return {
    id: true,
    title: true,
    originalTitle: true,
    originalLanguage: true,
    posterUrl: true,
    releaseDate: true,
    watchOffers: {
      where: offerWhere(args),
      select: { provider: { select: { id: true, name: true, logoPath: true } } },
    },
  } satisfies Prisma.MovieSelect;
}

type CardRow = Prisma.MovieGetPayload<{ select: ReturnType<typeof cardSelect> }>;

function toCard(row: CardRow): QueVeoMovie {
  const providers = new Map<number, QueVeoMovie['providers'][number]>();
  for (const offer of row.watchOffers) providers.set(offer.provider.id, offer.provider);
  return {
    id: row.id,
    title: row.title,
    originalTitle: row.originalTitle,
    originalLanguage: row.originalLanguage,
    posterUrl: row.posterUrl,
    releaseYear: row.releaseDate.getFullYear(),
    providers: [...providers.values()],
  };
}

async function getMamSection(
  country: string,
  providerIds: number[],
  scope: WatchScope,
  page: number
): Promise<QueVeoSection> {
  'use cache';
  cacheTag('watch-providers', 'mam');
  cacheLife('hours');

  const args = { country, providerIds, scope };
  const where: Prisma.MovieWhereInput = {
    mamTotalPicks: { gt: 0 },
    ...availabilityWhere(args),
  };
  const [rows, total] = await Promise.all([
    prisma.movie.findMany({
      where,
      select: cardSelect(args),
      orderBy: [{ mamRank: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      take: QUE_VEO_PAGE_SIZE * page,
    }),
    prisma.movie.count({ where }),
  ]);
  return { movies: rows.map(toCard), total };
}

async function getListsSection(
  country: string,
  providerIds: number[],
  scope: WatchScope,
  page: number
): Promise<QueVeoSection> {
  'use cache';
  // Lists are not tag-cached anywhere, so a short lifetime keeps new lists visible.
  cacheTag('watch-providers', 'lists');
  cacheLife('minutes');

  const args = { country, providerIds, scope };
  // Movies with MAM picks already qualify in the MAM section, so they are left out here.
  const rows = await prisma.movieList.findMany({
    where: {
      list: { status: 'PUBLISHED' },
      movie: { mamTotalPicks: 0, ...availabilityWhere(args) },
    },
    select: { movieId: true },
    orderBy: [{ list: { createdAt: 'desc' } }, { id: 'asc' }],
  });
  const orderedIds = [...new Set(rows.map((r) => r.movieId))];
  const pageIds = orderedIds.slice(0, QUE_VEO_PAGE_SIZE * page);
  if (pageIds.length === 0) return { movies: [], total: 0 };

  const movies = await prisma.movie.findMany({
    where: { id: { in: pageIds } },
    select: cardSelect(args),
  });
  const byId = new Map(movies.map((m) => [m.id, m]));
  return {
    movies: pageIds.flatMap((id) => {
      const row = byId.get(id);
      return row ? [toCard(row)] : [];
    }),
    total: orderedIds.length,
  };
}

/**
 * The ¿Qué veo hoy? sections. Sections grow with the page ("Ver más" shows
 * the first `24 * page`). Never reads the session: prefs come in as arguments.
 */
export async function getQueVeoMovies({
  country,
  providerIds,
  scope,
  mamPage,
  listsPage,
}: AvailabilityArgs & { mamPage: number; listsPage: number }): Promise<{
  mam: QueVeoSection;
  lists: QueVeoSection;
}> {
  const [mam, lists] = await Promise.all([
    getMamSection(country, providerIds, scope, clampPage(mamPage)),
    getListsSection(country, providerIds, scope, clampPage(listsPage)),
  ]);
  return { mam, lists };
}
