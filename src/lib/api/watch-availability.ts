import { cacheLife, cacheTag } from 'next/cache';
import { ImdbLtaBatchStatus } from '@generated/prisma/client';
import type { Prisma, WatchOfferKind } from '@generated/prisma/client';
import { prisma } from '@/lib/db';
import { getRegionWatchProviders, type TMDBRegionProvider } from '@/lib/tmdb';
import { DEFAULT_WATCH_COUNTRY } from '@/lib/watch-countries';
import {
  NO_QUE_VEO_FILTERS,
  queVeoFilterWhere,
  type QueVeoFilters,
} from '@/lib/que-veo-filters';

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
    // Strict: with services picked, only the member's own providers count,
    // whatever the offer kind.
    return { country, providerId: { in: providerIds }, kind: { in: AVAILABLE_KINDS } };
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
    // UTC, like the stored date and the decade filter.
    releaseYear: row.releaseDate.getUTCFullYear(),
    providers: [...providers.values()],
  };
}

async function getMamSection(
  country: string,
  providerIds: number[],
  scope: WatchScope,
  page: number,
  excludeIds: number[],
  filters: QueVeoFilters
): Promise<QueVeoSection> {
  'use cache';
  cacheTag('watch-providers', 'mam');
  cacheLife('hours');

  const args = { country, providerIds, scope };
  const where: Prisma.MovieWhereInput = {
    mamTotalPicks: { gt: 0 },
    ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
    ...availabilityWhere(args),
    AND: [queVeoFilterWhere(filters)],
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
  page: number,
  excludeIds: number[],
  filters: QueVeoFilters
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
      movie: {
        mamTotalPicks: 0,
        ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
        ...availabilityWhere(args),
        AND: [queVeoFilterWhere(filters)],
      },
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
 * Movies of the IMDB LTA lotes that are already closed ("released", as in
 * `loadMovieBatchStates`): in at least one CLOSED batch and not in the OPEN one.
 * Newest closed batch first, then position. Movies the MAM or lists sections
 * already show are left out. Returns movies only: no scores, counts or ranks.
 */
async function getLtaSection(
  country: string,
  providerIds: number[],
  scope: WatchScope,
  page: number,
  excludeIds: number[],
  filters: QueVeoFilters
): Promise<QueVeoSection> {
  'use cache';
  // Lists and batches are not tag-cached anywhere, so a short lifetime keeps rotations visible.
  cacheTag('watch-providers', 'imdb-lta-batches');
  cacheLife('minutes');

  const args = { country, providerIds, scope };
  const rows = await prisma.imdbLtaBatchMovie.findMany({
    where: {
      batch: { status: ImdbLtaBatchStatus.CLOSED },
      movie: {
        imdbLtaBatchMovies: { none: { batch: { status: ImdbLtaBatchStatus.OPEN } } },
        // Shown in "Del top MAM" or "De las listas" instead.
        mamTotalPicks: 0,
        MovieList: { none: { list: { status: 'PUBLISHED' } } },
        ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
        ...availabilityWhere(args),
        AND: [queVeoFilterWhere(filters)],
      },
    },
    select: { movieId: true },
    orderBy: [{ batch: { number: 'desc' } }, { position: 'asc' }],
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
 * the first `24 * page`). Never reads the session: prefs and the member's
 * seen ids (`excludeMovieIds`) come in as arguments.
 */
export async function getQueVeoMovies({
  country,
  providerIds,
  scope,
  mamPage,
  listsPage,
  ltaPage,
  excludeMovieIds = [],
  filters = NO_QUE_VEO_FILTERS,
}: AvailabilityArgs & {
  mamPage: number;
  listsPage: number;
  ltaPage: number;
  /** Movies to leave out of every section (the member's seen ones). */
  excludeMovieIds?: number[];
  /** Only narrow each section. Pass them cleaned (`cleanQueVeoFilters`). */
  filters?: QueVeoFilters;
}): Promise<{
  mam: QueVeoSection;
  lists: QueVeoSection;
  lta: QueVeoSection;
}> {
  // Sorted so the same set always makes the same cache key.
  const exclude = excludeMovieIds.toSorted((a, b) => a - b);
  const [mam, lists, lta] = await Promise.all([
    getMamSection(country, providerIds, scope, clampPage(mamPage), exclude, filters),
    getListsSection(country, providerIds, scope, clampPage(listsPage), exclude, filters),
    getLtaSection(country, providerIds, scope, clampPage(ltaPage), exclude, filters),
  ]);
  return { mam, lists, lta };
}
