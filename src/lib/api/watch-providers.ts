import * as z from 'zod';
import { DEFAULT_WATCH_COUNTRY } from '@/lib/watch-countries';
import { prisma } from '@/lib/db';
import { getCurrentSession } from '@/lib/get-session';
import { getUserWatchPrefs } from '@/lib/api/watch-availability';
import {
  getMovieSyncData,
  type TMDBMovieSyncData,
  type TMDBWatchProviderCountry,
} from '@/lib/tmdb';

/** Movies refreshed per cron call. Small enough to answer within cron-job.org's 30 s timeout. */
export const WATCH_PROVIDERS_BATCH_SIZE = 150;
export const WATCH_PROVIDERS_MAX_BATCH_SIZE = 500;

/** Parallel TMDB requests while syncing. TMDB allows roughly 50 per second. */
const SYNC_CONCURRENCY = 10;

/** Ways to watch that we keep. Buying is left out on purpose. */
const WATCH_PROVIDER_KINDS = ['flatrate', 'free', 'ads', 'rent'] as const;

const OFFER_KIND = {
  flatrate: 'FLATRATE',
  free: 'FREE',
  ads: 'ADS',
  rent: 'RENT',
} as const satisfies Record<(typeof WATCH_PROVIDER_KINDS)[number], string>;

export type WatchProviderKind = (typeof WATCH_PROVIDER_KINDS)[number];

const watchProviderSchema = z.object({
  id: z.number(),
  name: z.string(),
  logoPath: z.string().nullable(),
});

const storedProvidersSchema = z.object({
  flatrate: z.array(watchProviderSchema).default([]),
  free: z.array(watchProviderSchema).default([]),
  ads: z.array(watchProviderSchema).default([]),
  rent: z.array(watchProviderSchema).default([]),
});

type WatchProvider = z.infer<typeof watchProviderSchema>;
export type StoredWatchProviders = z.infer<typeof storedProvidersSchema>;

export type MovieWatchProvidersView = {
  country: string;
  link: string | null;
  providers: StoredWatchProviders;
  /** TMDB ids of the member's own services (`User.streamingProviderIds`). */
  myProviderIds: number[];
};

export function toStoredProviders(
  data: TMDBWatchProviderCountry
): StoredWatchProviders {
  const pick = (kind: WatchProviderKind): WatchProvider[] =>
    (data[kind] ?? [])
      .toSorted(
        (a, b) => (a.display_priority ?? 999) - (b.display_priority ?? 999)
      )
      .map((p) => ({
        id: p.provider_id,
        name: p.provider_name,
        logoPath: p.logo_path,
      }));

  return {
    flatrate: pick('flatrate'),
    free: pick('free'),
    ads: pick('ads'),
    rent: pick('rent'),
  };
}

function hasAnyProvider(providers: StoredWatchProviders) {
  return WATCH_PROVIDER_KINDS.some((kind) => providers[kind].length > 0);
}

/** Countries worth storing: every member's `watchCountry`, plus the default. */
export async function getTrackedWatchCountries(): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: { watchCountry: { not: null } },
    select: { watchCountry: true },
    distinct: ['watchCountry'],
  });

  const countries = new Set<string>([DEFAULT_WATCH_COUNTRY]);
  for (const row of rows) {
    const code = row.watchCountry?.trim().toUpperCase();
    if (code && /^[A-Z]{2}$/.test(code)) countries.add(code);
  }
  return [...countries].sort();
}

export type WatchProvidersSyncResult = {
  countries: string[];
  processed: number;
  updated: number;
  failed: number;
};

type MovieRows = {
  country: string;
  link: string | null;
  providers: StoredWatchProviders;
}[];

/** Genres, directors and countries to add: a kind the movie already has stays empty. */
type MovieFill = NonNullable<TMDBMovieSyncData['lists']>;

type MovieSync = { rows: MovieRows; details: TMDBMovieSyncData['details']; fill: MovieFill };

/** How many of each kind the movie already has. */
type MovieCounts = { genres: number; directors: number; countries: number };

function toFill(counts: MovieCounts, lists: TMDBMovieSyncData['lists']): MovieFill {
  return {
    genres: counts.genres ? [] : (lists?.genres ?? []),
    directors: counts.directors ? [] : (lists?.directors ?? []),
    countries: counts.countries
      ? []
      : (lists?.countries ?? [])
          .map((c) => ({ code: c.code.trim().toUpperCase(), name: c.name }))
          .filter((c) => c.code),
  };
}

/** Reads TMDB for one movie. `null` when the call fails: nothing is written for it. */
async function fetchMovieRows(
  movie: { tmdbId: number; counts: MovieCounts },
  countries: string[]
): Promise<MovieSync | null> {
  const result = await getMovieSyncData(movie.tmdbId, {
    withCredits: movie.counts.directors === 0,
  });
  if (result === null) return null;

  const rows = countries.flatMap((country) => {
    const data = result.providers[country];
    if (!data) return [];
    const providers = toStoredProviders(data);
    if (!hasAnyProvider(providers)) return [];
    return [{ country, link: data.link ?? null, providers }];
  });
  return { rows, details: result.details, fill: toFill(movie.counts, result.lists) };
}

/**
 * Upserts the provider catalogue seen in a chunk, once and in id order, outside the
 * per-movie transactions: shared rows (Apple TV...) would otherwise serialise those
 * transactions, and two movies upserting in different orders could deadlock.
 */
async function upsertCatalogue(chunkRows: MovieRows[]) {
  const catalogue = new Map<number, WatchProvider>();
  for (const rows of chunkRows) {
    for (const row of rows) {
      for (const kind of WATCH_PROVIDER_KINDS) {
        for (const p of row.providers[kind]) catalogue.set(p.id, p);
      }
    }
  }
  for (const p of [...catalogue.values()].toSorted((a, b) => a.id - b.id)) {
    await prisma.watchProvider.upsert({
      where: { id: p.id },
      create: { id: p.id, name: p.name, logoPath: p.logoPath },
      update: { name: p.name, logoPath: p.logoPath },
    });
  }
}

/** One per key, in key order. */
function uniqueSorted<T>(items: T[], key: (item: T) => string): T[] {
  return [...new Map(items.map((item) => [key(item), item])).entries()]
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
    .map(([, item]) => item);
}

/** Row ids by genre name, director name and country code. */
type SharedIds = Record<keyof MovieFill, Map<string, number>>;

/**
 * Creates the genres, directors and countries a chunk needs and returns their ids. Once,
 * sorted and outside the per-movie transactions, for the same reason as `upsertCatalogue`.
 */
async function createShared(fills: MovieFill[]): Promise<SharedIds> {
  const ids: SharedIds = { genres: new Map(), directors: new Map(), countries: new Map() };

  const genres = uniqueSorted(fills.flatMap((f) => f.genres), (g) => g.name);
  if (genres.length > 0) {
    await prisma.genre.createMany({
      data: genres.map((g) => ({ name: g.name, tmdbId: g.id })),
      skipDuplicates: true,
    });
    const rows = await prisma.genre.findMany({
      where: { name: { in: genres.map((g) => g.name) } },
      select: { id: true, name: true },
    });
    ids.genres = new Map(rows.map((row) => [row.name, row.id]));
  }

  const directors = uniqueSorted(fills.flatMap((f) => f.directors), (d) => d.name);
  if (directors.length > 0) {
    await prisma.director.createMany({
      data: directors.map((d) => ({ name: d.name, tmdbId: d.id })),
      skipDuplicates: true,
    });
    const rows = await prisma.director.findMany({
      where: { name: { in: directors.map((d) => d.name) } },
      select: { id: true, name: true },
    });
    ids.directors = new Map(rows.map((row) => [row.name, row.id]));
  }

  const countries = uniqueSorted(fills.flatMap((f) => f.countries), (c) => c.code);
  if (countries.length > 0) {
    await prisma.country.createMany({ data: countries, skipDuplicates: true });
    const rows = await prisma.country.findMany({
      where: { code: { in: countries.map((c) => c.code) } },
      select: { id: true, code: true },
    });
    ids.countries = new Map(rows.map((row) => [row.code, row.id]));
  }

  return ids;
}

async function writeMovie(
  movieId: number,
  { rows, details, fill }: MovieSync,
  ids: SharedIds | null
) {
  const genreIds = fill.genres.flatMap((g) => ids?.genres.get(g.name) ?? []);
  const directorIds = fill.directors.flatMap((d) => ids?.directors.get(d.name) ?? []);
  const countryIds = fill.countries.flatMap((c) => ids?.countries.get(c.code) ?? []);
  const links = [
    ...(genreIds.length > 0
      ? [
          prisma.movieGenre.createMany({
            data: genreIds.map((genreId) => ({ movieId, genreId })),
            skipDuplicates: true,
          }),
        ]
      : []),
    ...(directorIds.length > 0
      ? [
          prisma.movieDirector.createMany({
            data: directorIds.map((directorId) => ({ movieId, directorId })),
            skipDuplicates: true,
          }),
        ]
      : []),
    ...(countryIds.length > 0
      ? [
          prisma.movieCountry.createMany({
            data: countryIds.map((countryId) => ({ movieId, countryId })),
            skipDuplicates: true,
          }),
        ]
      : []),
  ];

  // Normalized copy of the JSON for querying (one row per country, provider and kind).
  const offers = rows.flatMap((row) =>
    WATCH_PROVIDER_KINDS.flatMap((kind) =>
      row.providers[kind].map((p) => ({
        movieId,
        country: row.country,
        providerId: p.id,
        kind: OFFER_KIND[kind],
      }))
    )
  );

  await prisma.$transaction([
    // Replace every offer of the movie: countries that lost all options disappear too.
    prisma.movieWatchOffer.deleteMany({ where: { movieId } }),
    prisma.movieWatchOffer.createMany({ data: offers, skipDuplicates: true }),
    prisma.movieWatchProviders.deleteMany({
      where: {
        movieId,
        country: { notIn: rows.map((row) => row.country) },
      },
    }),
    ...rows.map((row) =>
      prisma.movieWatchProviders.upsert({
        where: { movieId_country: { movieId, country: row.country } },
        create: {
          movieId,
          country: row.country,
          link: row.link,
          providers: JSON.stringify(row.providers),
        },
        update: { link: row.link, providers: JSON.stringify(row.providers) },
      })
    ),
    prisma.movie.update({
      where: { id: movieId },
      data: { watchProvidersSyncedAt: new Date(), ...details },
    }),
    ...links,
  ]);
}

/**
 * Refreshes the `limit` movies synced longest ago (never-synced first).
 * A movie whose TMDB request fails keeps its old sync date, so the next call retries it.
 */
export async function syncWatchProvidersBatch(
  limit = WATCH_PROVIDERS_BATCH_SIZE
): Promise<WatchProvidersSyncResult> {
  const countries = await getTrackedWatchCountries();
  const movies = await prisma.movie.findMany({
    where: { tmdbId: { not: null } },
    select: {
      id: true,
      tmdbId: true,
      _count: { select: { genres: true, directors: true, countries: true } },
    },
    orderBy: [
      { watchProvidersSyncedAt: { sort: 'asc', nulls: 'first' } },
      { id: 'asc' },
    ],
    take: limit,
  });

  let updated = 0;
  let failed = 0;

  for (let i = 0; i < movies.length; i += SYNC_CONCURRENCY) {
    const chunk = movies.slice(i, i + SYNC_CONCURRENCY);
    const fetched = await Promise.allSettled(
      chunk.map((movie) =>
        fetchMovieRows({ tmdbId: movie.tmdbId!, counts: movie._count }, countries)
      )
    );
    const synced = fetched.map((outcome) => {
      if (outcome.status === 'fulfilled') return outcome.value;
      console.error('Watch providers sync failed:', outcome.reason);
      return null;
    });

    let catalogueOk = true;
    try {
      await upsertCatalogue(synced.flatMap((movie) => (movie ? [movie.rows] : [])));
    } catch (error) {
      console.error('Watch providers catalogue upsert failed:', error);
      catalogueOk = false;
    }

    // A failure here only skips the fill: the next round retries it.
    let sharedIds: SharedIds | null = null;
    try {
      sharedIds = await createShared(synced.flatMap((movie) => (movie ? [movie.fill] : [])));
    } catch (error) {
      console.error('Watch providers genres, directors and countries failed:', error);
    }

    const written = await Promise.allSettled(
      chunk.map(async (movie, index) => {
        const sync = synced[index];
        if (!sync || !catalogueOk) return false;
        await writeMovie(movie.id, sync, sharedIds);
        return true;
      })
    );
    for (const outcome of written) {
      if (outcome.status === 'fulfilled' && outcome.value) updated++;
      else {
        if (outcome.status === 'rejected') {
          console.error('Watch providers sync failed:', outcome.reason);
        }
        failed++;
      }
    }
  }

  return { countries, processed: movies.length, updated, failed };
}

function parseStoredProviders(raw: string): StoredWatchProviders | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = storedProvidersSchema.safeParse(json);
  if (!parsed.success || !hasAnyProvider(parsed.data)) return null;
  return parsed.data;
}

/** "Dónde verla" for the signed-in member's country. */
export async function getWatchProvidersForCurrentUser(
  movieId: number
): Promise<MovieWatchProvidersView | null> {
  const session = await getCurrentSession();
  if (!session?.user) return null;

  // One user read for both the country and the member's services.
  const { country, providerIds } = await getUserWatchPrefs(session.user.id);

  const row = await prisma.movieWatchProviders.findUnique({
    where: { movieId_country: { movieId, country } },
    select: { link: true, providers: true },
  });
  if (!row) return null;

  const providers = parseStoredProviders(row.providers);
  if (!providers) return null;

  return { country, link: row.link, providers, myProviderIds: providerIds };
}

/** Compact "Dónde verla" for a card: watch-now providers, or a rent-only flag. */
export type WatchBadge = {
  /** `isMine`: the provider is one of the member's own services. */
  providers: (WatchProvider & { isMine: boolean })[];
  rentOnly: boolean;
};

/**
 * Watch badges for many movies in one query, in the signed-in member's country.
 * Only subscription, free and free-with-ads providers are listed, each marked
 * `isMine` when it is one of the member's picked services. A movie with
 * stored options but none of those kinds gets `rentOnly`. Movies with no stored
 * row for the country are left out of the map.
 */
export async function getWatchBadgesForCurrentUser(
  movieIds: number[]
): Promise<Record<number, WatchBadge>> {
  if (movieIds.length === 0) return {};

  const session = await getCurrentSession();
  if (!session?.user) return {};

  // One user read for both the country and the member's services.
  const { country, providerIds } = await getUserWatchPrefs(session.user.id);
  const mine = new Set(providerIds);

  const rows = await prisma.movieWatchProviders.findMany({
    where: { country, movieId: { in: movieIds } },
    select: { movieId: true, providers: true },
  });

  const badges: Record<number, WatchBadge> = {};
  for (const row of rows) {
    const stored = parseStoredProviders(row.providers);
    if (!stored) continue;

    const seen = new Set<number>();
    const providers = [...stored.flatrate, ...stored.free, ...stored.ads].filter(
      (provider) => {
        if (seen.has(provider.id)) return false;
        seen.add(provider.id);
        return true;
      }
    ).map((provider) => ({ ...provider, isMine: mine.has(provider.id) }));
    badges[row.movieId] = {
      providers,
      rentOnly: providers.length === 0 && stored.rent.length > 0,
    };
  }
  return badges;
}
