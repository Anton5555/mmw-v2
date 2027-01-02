'use client';

import { Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memberHref } from '@/lib/users/member-href';
import { runAction } from '@/lib/run-action';
import { useInView } from 'react-intersection-observer';
import { FocusCards } from './ui/focus-cards';
import {
  SeenSelectionButton,
  SeenSelectionProvider,
} from './movie/seen-selection';
import { loadMoreMoviesAction } from '@/lib/actions/lists/load-more-movies';
import { removeListMovieAction } from '@/lib/actions/lists/remove-list-movie';
import { canRemoveMovie } from '@/lib/lists/permissions';
import type { ListStatus, Movie } from '@generated/prisma/client';
import { posterSrc } from '@/lib/poster-src';
import type { MovieFilters } from '@/lib/movie-filters';

const ITEMS_PER_PAGE = 20;

type ListMovie = Omit<Movie, 'keywords' | 'overviewEs'> & {
  MovieList?: { addedById: string | null; addedBy: { name: string } | null }[];
};

interface MovieGridProps {
  initialMovies: ListMovie[];
  listId: number;
  hasMore: boolean;
  totalMovies: number;
  /** The search and filters of the first page, so "load more" keeps them. */
  title?: string;
  filters?: MovieFilters;
  /** Ids the signed-in member saw (their own only). */
  seenIds: number[];
  /** Hide the movies the member saw (resolved on the server for load-more). */
  hideSeen?: boolean;
  /** Open and closed lists show who added each movie and who may remove it. */
  collab?: {
    list: { status: ListStatus; ownerId: string | null };
    viewer: { userId: string; role?: string | null };
  };
}

export function MovieGrid({
  initialMovies,
  listId,
  title,
  filters,
  hasMore: initialHasMore,
  seenIds,
  hideSeen = false,
  collab,
}: MovieGridProps) {
  const router = useRouter();
  const [movies, setMovies] = useState(initialMovies);
  const seenSet = new Set(seenIds);
  // A movie marked past the first page stays in state (a first-page one remounts
  // the grid), so hide it here.
  const shownMovies = hideSeen
    ? movies.filter((m) => !seenSet.has(m.id))
    : movies;
  const [removingId, setRemovingId] = useState<number | null>(null);

  const handleRemove = async (movieId: number) => {
    setRemovingId(movieId);
    try {
      const result = await runAction(
        removeListMovieAction({ listId, movieId }),
        { success: 'Película quitada de la lista' }
      );
      if (!result) return;
      setMovies((prev) => prev.filter((m) => m.id !== movieId));
      router.refresh();
    } finally {
      setRemovingId(null);
    }
  };

  const renderFooter = (movie: ListMovie) => {
    if (!collab || collab.list.status === 'PUBLISHED') return undefined;
    const entry = movie.MovieList?.[0];
    const addedByName = entry?.addedBy?.name;
    const removable = canRemoveMovie(
      collab.list,
      collab.viewer,
      entry?.addedById ?? null
    );
    if (!addedByName && !removable) return undefined;

    return (
      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          {addedByName && entry?.addedById ? (
            <>
              Agregada por{' '}
              <Link
                href={memberHref({ slug: null, id: entry.addedById })}
                className="hover:underline"
              >
                {addedByName}
              </Link>
            </>
          ) : (
            ''
          )}
        </span>
        {removable && (
          <button
            type="button"
            onClick={() => void handleRemove(movie.id)}
            disabled={removingId === movie.id}
            aria-label={`Quitar ${movie.title} de la lista`}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-destructive hover:bg-destructive/10 disabled:opacity-50"
          >
            <X className="h-3 w-3" aria-hidden />
            Quitar
          </button>
        )}
      </div>
    );
  };
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [isLoading, setIsLoading] = useState(false);

  const { ref, inView } = useInView();
  // A failed load waits for the sentinel to come back, or it would retry without
  // end.
  const [failed, setFailed] = useState(false);
  if (failed && !inView) setFailed(false);

  useEffect(() => {
    const loadMore = async () => {
      if (isLoading || !hasMore || failed) return;

      setIsLoading(true);

      try {
        const result = await loadMoreMoviesAction({
          listId,
          loadedIds: movies.map((m) => m.id),
          take: ITEMS_PER_PAGE,
          title,
          filters,
          hideSeen,
        });

        if (!result.ok) {
          console.error('Failed to load more movies:', result.error);
          setFailed(true);
          return;
        }

        const newMovies = result.movies;
        if (Array.isArray(newMovies)) {
          setMovies((prev) => {
            const have = new Set(prev.map((m) => m.id));
            return [...prev, ...newMovies.filter((m) => !have.has(m.id))];
          });
          // An empty page must not be asked for again.
          setHasMore(!!result.hasMore && newMovies.length > 0);
        }
      } catch (error) {
        console.error('Failed to load more movies:', error);
        setFailed(true);
      } finally {
        setIsLoading(false);
      }
    };

    if (inView) {
      loadMore();
    }
  }, [inView, hasMore, isLoading, failed, listId, movies, title, filters, hideSeen]);

  return (
    <SeenSelectionProvider
      movies={shownMovies.map((movie) => ({
        id: movie.id,
        seen: seenSet.has(movie.id),
      }))}
    >
      <div className="mb-4 flex justify-end">
        <SeenSelectionButton />
      </div>
      <FocusCards
        cards={shownMovies.map((movie) => ({
          id: movie.id,
          title:
            movie.originalLanguage === 'es' ? movie.originalTitle : movie.title,
          src: posterSrc(movie.posterUrl),
          href: `/lists/movie/${movie.id}?listId=${listId}`,
          footer: renderFooter(movie),
          seen: seenSet.has(movie.id),
        }))}
      />

      {hasMore && (
        <div ref={ref} className="mt-8 flex justify-center">
          {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
        </div>
      )}
    </SeenSelectionProvider>
  );
}
