import { getListMovies } from '@/lib/api/lists';
import { MovieGrid } from './movie-grid';
import { Film } from 'lucide-react';
import type { ListStatus } from '@generated/prisma/client';

interface ListMovieGridProps {
  listId: number;
  title?: string;
  genre?: string;
  director?: string;
  country?: string;
  seenIds: number[];
  hideSeen?: boolean;
  collab?: {
    list: { status: ListStatus; ownerId: string | null };
    viewer: { userId: string; role?: string | null };
  };
}

const ITEMS_PER_PAGE = 20;

export async function ListMovieGrid({
  listId,
  title,
  genre,
  director,
  country,
  seenIds,
  hideSeen = false,
  collab,
}: ListMovieGridProps) {
  const { movies, totalMovies, hasMore } = await getListMovies({
    listId,
    take: ITEMS_PER_PAGE,
    skip: 0,
    title,
    genre,
    director,
    country,
    excludeMovieIds: hideSeen ? seenIds : undefined,
  });

  const hasFilters = Boolean(
    title || genre || director || country || hideSeen
  );

  if (movies.length === 0 && !hasFilters && collab?.list.status === 'OPEN') {
    return (
      <div className="text-center py-12">
        <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
        <h3 className="text-lg font-semibold mb-2">
          Todavía no hay películas
        </h3>
        <p className="text-muted-foreground">
          Sé el primero en sumar una.
        </p>
      </div>
    );
  }

  if (movies.length === 0) {
    return (
      <div className="text-center py-12">
        <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
        <h3 className="text-lg font-semibold mb-2">
          No se encontraron películas
        </h3>
        <p className="text-muted-foreground">
          Intenta ajustar tus criterios de búsqueda
        </p>
      </div>
    );
  }

  return (
    <MovieGrid
      key={movies.map((m) => m.id).join(',')}
      collab={collab}
      initialMovies={movies}
      listId={listId}
      hasMore={hasMore}
      totalMovies={totalMovies}
      seenIds={seenIds}
      hideSeen={hideSeen}
    />
  );
}
