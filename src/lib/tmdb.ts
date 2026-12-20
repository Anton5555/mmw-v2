import { cacheLife, cacheTag } from 'next/cache';
import * as z from 'zod';
import { env } from '@/env';

export interface TMDBMovieResponse {
  movie_results: MovieResult[];
}

interface MovieResult {
  id: number;
  title: string;
  release_date: string;
  original_language: string;
  original_title: string;
  poster_path: string;
  imdbId: string;
}

const movieValidator = (movie: TMDBMovieResponse) => {
  return Boolean(movie?.movie_results?.[0]);
};

export async function getMovieById(imdbId: string) {
  "use cache";
  cacheLife('hours'); // Movie data from TMDB doesn't change frequently
  try {
    const response = await fetch(
      `https://api.themoviedb.org/3/find/${imdbId}?api_key=${env.TMDB_API_KEY}&external_source=imdb_id`
    );

    if (!response.ok) {
      console.error(
        `TMDB API error while fetching IMDb ID ${imdbId}: ${response.status} ${response.statusText}`
      );
      return null;
    }

    const result = (await response.json()) as TMDBMovieResponse;

    if (!movieValidator(result)) {
      // An IMDb ID TMDB has no movie for (a series, an episode, a typo) is
      // expected user input, not a bug: warn so Sentry's console capture skips it.
      console.warn(`TMDB has no movie for IMDb ID ${imdbId}`);
      return null;
    }

    const movieData = result.movie_results[0];
    if (!movieData) {
      throw new Error(`No se encontró la película con ID ${imdbId}`);
    }

    return {
      id: movieData.id,
      title: movieData.title,
      release_date: movieData.release_date,
      original_language: movieData.original_language,
      original_title: movieData.original_title,
      poster_path: movieData.poster_path
        ? `https://image.tmdb.org/t/p/original${movieData.poster_path}`
        : '',
      imdbId,
    };
  } catch (error) {
    console.error(`Error fetching data for IMDb ID ${imdbId}:`, error);
    return null;
  }
}

interface TMDBMovieDetailsResponse {
  id: number;
  genres: Array<{ id: number; name: string }>;
  credits?: {
    crew: Array<{ job: string; name: string; id?: number }>;
  };
}

export interface MovieDetails {
  director?: string;
  genre?: string;
}

interface TMDBMovieDetailsFullResponse {
  id: number;
  genres: Array<{ id: number; name: string }>;
  production_countries?: Array<{ iso_3166_1: string; name: string }>;
  credits?: {
    crew: Array<{ job: string; name: string; id?: number }>;
  };
}

export interface MovieDetailsFull {
  genres: Array<{ id: number; name: string }>;
  directors: Array<{ id?: number; name: string }>;
  countries: Array<{ code: string; name: string }>;
  tmdbId: number;
}

export interface TMDBMovieSearchResult {
  id: number;
  title: string;
  release_date: string;
  original_language: string;
  original_title: string;
  poster_path: string | null;
}

interface TMDBMovieSearchResponse {
  results: TMDBMovieSearchResult[];
  total_results: number;
  total_pages: number;
}

export interface TMDBBackdrop {
  file_path: string;
  width: number;
  height: number;
  vote_average: number;
  vote_count: number;
  iso_639_1: string | null;
}

type TMDBImagesResponse = {
  backdrops?: TMDBBackdrop[];
};

/**
 * Textless backdrops for a movie, highest vote_count first.
 */
export async function getMovieBackdrops(
  tmdbId: number
): Promise<TMDBBackdrop[]> {
  try {
    const response = await fetch(
      `https://api.themoviedb.org/3/movie/${tmdbId}/images?api_key=${env.TMDB_API_KEY}&include_image_language=null`
    );

    if (!response.ok) {
      console.error(
        `TMDB images API error for movie ${tmdbId}: ${response.status}`
      );
      return [];
    }

    const data = (await response.json()) as TMDBImagesResponse;
    const backdrops = data.backdrops ?? [];
    return backdrops.toSorted(
      (a, b) =>
        b.vote_count - a.vote_count || b.vote_average - a.vote_average
    );
  } catch (error) {
    console.error(`Error fetching backdrops for TMDB ID ${tmdbId}:`, error);
    return [];
  }
}

/**
 * Search for movies by name using TMDB API
 * @param query Movie name to search for
 * @param year Optional year to filter results
 * @returns Array of matching movies, or null if error
 */
export async function searchMovieByName(
  query: string,
  year?: number
): Promise<TMDBMovieSearchResult[] | null> {
  try {
    let url = `https://api.themoviedb.org/3/search/movie?api_key=${env.TMDB_API_KEY}&query=${encodeURIComponent(query)}&language=en-US`;
    if (year) {
      url += `&year=${year}`;
    }

    const response = await fetch(url);

    if (!response.ok) {
      console.error(`TMDB search API error: ${response.status}`);
      return null;
    }

    const data = (await response.json()) as TMDBMovieSearchResponse;
    return data.results || [];
  } catch (error) {
    console.error(`Error searching TMDB for "${query}":`, error);
    return null;
  }
}

/**
 * Cached wrapper over `searchMovieByName` for the movie picker: the same query
 * typed by several members within a few minutes hits TMDB once.
 */
export async function searchMoviesCached(
  query: string
): Promise<TMDBMovieSearchResult[] | null> {
  try {
    return await searchMoviesCachedOrThrow(query);
  } catch {
    return null;
  }
}

// Throws on failure so a failed search is not stored in the cache.
async function searchMoviesCachedOrThrow(
  query: string
): Promise<TMDBMovieSearchResult[]> {
  "use cache";
  cacheLife('minutes');
  const results = await searchMovieByName(query);
  if (!results) throw new Error('TMDB search failed');
  return results;
}

/**
 * IMDb id of a TMDB movie. Returns `null` when TMDB has none (404, empty
 * `imdb_id`) or the call fails.
 */
export async function getImdbIdByTmdbId(
  tmdbId: number
): Promise<string | null> {
  try {
    const response = await fetch(
      `https://api.themoviedb.org/3/movie/${tmdbId}/external_ids?api_key=${env.TMDB_API_KEY}`
    );

    if (!response.ok) {
      console.error(
        `TMDB external_ids error for movie ${tmdbId}: ${response.status}`
      );
      return null;
    }

    const data = (await response.json()) as { imdb_id?: string | null };
    return data.imdb_id || null;
  } catch (error) {
    console.error(`Error fetching IMDb ID for TMDB ID ${tmdbId}:`, error);
    return null;
  }
}

/**
 * Get movie details (director and genre) from TMDB by TMDB movie ID
 * Returns only first director and genre for backward compatibility
 */
export async function getMovieDetails(tmdbId: number): Promise<MovieDetails | null> {
  "use cache";
  cacheLife('hours'); // Movie details from TMDB don't change frequently
  try {
    const response = await fetch(
      `https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${env.TMDB_API_KEY}&append_to_response=credits`
    );

    if (!response.ok) {
      console.error(`TMDB API error for movie ${tmdbId}: ${response.status}`);
      return null;
    }

    const data = (await response.json()) as TMDBMovieDetailsResponse;

    // Get director from credits.crew
    const director =
      data.credits?.crew.find((person) => person.job === 'Director')?.name ||
      undefined;

    // Get first genre name
    const genre = data.genres?.[0]?.name || undefined;

    return {
      director,
      genre,
    };
  } catch (error) {
    console.error(`Error fetching movie details for TMDB ID ${tmdbId}:`, error);
    return null;
  }
}

/**
 * Get full movie details (all genres and directors) from TMDB by TMDB movie ID
 * Returns all genres and directors for database storage
 */
export async function getMovieDetailsFull(tmdbId: number): Promise<MovieDetailsFull | null> {
  "use cache";
  cacheLife('hours'); // Movie details from TMDB don't change frequently
  try {
    const response = await fetch(
      `https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${env.TMDB_API_KEY}&append_to_response=credits`
    );

    if (!response.ok) {
      console.error(`TMDB API error for movie ${tmdbId}: ${response.status}`);
      return null;
    }

    const data = (await response.json()) as TMDBMovieDetailsFullResponse;

    // Get all directors from credits.crew
    const directors = data.credits?.crew
      .filter((person) => person.job === 'Director')
      .map((person) => ({
        id: person.id,
        name: person.name,
      })) || [];

    // Get all genres
    const genres = data.genres || [];

    // Get all production countries
    const countries =
      data.production_countries?.map((country) => ({
        code: country.iso_3166_1,
        name: country.name,
      })) || [];

    return {
      genres,
      directors,
      countries,
      tmdbId: data.id,
    };
  } catch (error) {
    console.error(`Error fetching full movie details for TMDB ID ${tmdbId}:`, error);
    return null;
  }
}

type TMDBWatchProvider = {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority?: number;
};

export type TMDBWatchProviderCountry = {
  link?: string;
  flatrate?: TMDBWatchProvider[];
  free?: TMDBWatchProvider[];
  ads?: TMDBWatchProvider[];
  rent?: TMDBWatchProvider[];
  buy?: TMDBWatchProvider[];
};

/**
 * Watch providers for every country (data by JustWatch).
 * Returns `{}` when TMDB has no such movie (404), `null` on any other failure.
 */
export async function getMovieWatchProviders(
  tmdbId: number
): Promise<Record<string, TMDBWatchProviderCountry> | null> {
  try {
    const response = await fetch(
      `https://api.themoviedb.org/3/movie/${tmdbId}/watch/providers?api_key=${env.TMDB_API_KEY}`,
      { cache: 'no-store' }
    );

    if (response.status === 404) return {};
    if (!response.ok) {
      console.error(
        `TMDB watch providers error for movie ${tmdbId}: ${response.status}`
      );
      return null;
    }

    const data = (await response.json()) as {
      results?: Record<string, TMDBWatchProviderCountry>;
    };
    return data.results ?? {};
  } catch (error) {
    console.error(
      `Error fetching watch providers for TMDB ID ${tmdbId}:`,
      error
    );
    return null;
  }
}

const regionProvidersSchema = z.object({
  results: z.array(
    z.object({
      provider_id: z.number(),
      provider_name: z.string(),
      logo_path: z.string().nullable().optional(),
      display_priority: z.number().optional(),
      display_priorities: z.record(z.string(), z.number()).optional(),
    })
  ),
});

export type TMDBRegionProvider = {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority?: number;
  display_priorities?: Record<string, number>;
};

/** Cached only on success: a failure throws, and a thrown `use cache` result is never stored. */
async function fetchRegionWatchProvidersCached(
  country: string
): Promise<TMDBRegionProvider[]> {
  'use cache';
  cacheLife('days');
  cacheTag(`tmdb-providers:${country}`);

  const response = await fetch(
    `https://api.themoviedb.org/3/watch/providers/movie?api_key=${env.TMDB_API_KEY}&watch_region=${country}&language=es-AR`
  );
  if (!response.ok) {
    throw new Error(`TMDB region providers error for ${country}: ${response.status}`);
  }
  const parsed = regionProvidersSchema.parse(await response.json());
  return parsed.results.map((p) => ({
    provider_id: p.provider_id,
    provider_name: p.provider_name,
    logo_path: p.logo_path ?? null,
    display_priority: p.display_priority,
    display_priorities: p.display_priorities,
  }));
}

/**
 * Every streaming service TMDB lists for a country (data by JustWatch).
 * `null` on any failure; failures are not cached.
 */
export async function getRegionWatchProviders(
  country: string
): Promise<TMDBRegionProvider[] | null> {
  try {
    return await fetchRegionWatchProvidersCached(country);
  } catch (error) {
    console.error(`Error fetching watch providers for region ${country}:`, error);
    return null;
  }
}
