import { getListMovies } from '@/lib/api/lists';
import { MovieGrid } from './movie-grid';
import { Film } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ListDescriptionButton } from '@/components/list-description-search';
import { searchElsewhereLinks } from '@/lib/lists/search-elsewhere';
import { isModelConfigured } from '@/lib/movie-text-search/model';
import { hasMovieFilters, type MovieFilters } from '@/lib/movie-filters';
import type { ListStatus } from '@generated/prisma/client';

interface ListMovieGridProps {
  listId: number;
  title?: string;
  filters: MovieFilters;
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
  filters,
  seenIds,
  hideSeen = false,
  collab,
}: ListMovieGridProps) {
  const { movies, totalMovies, hasMore } = await getListMovies({
    listId,
    take: ITEMS_PER_PAGE,
    skip: 0,
    title,
    filters,
    excludeMovieIds: hideSeen ? seenIds : undefined,
  });

  const hasFilters = Boolean(title) || hasMovieFilters(filters) || hideSeen;

  if (movies.length === 0 && !hasFilters && collab?.list.status === 'OPEN') {
    return (
      <div className="text-center py-12">
        <Film className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
        <h2 className="text-lg font-semibold mb-2">
          Todavía no hay películas
        </h2>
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
        <h2 className="text-lg font-semibold mb-2">
          No se encontraron películas
        </h2>
        <p className="text-muted-foreground">
          Intenta ajustar tus criterios de búsqueda
        </p>
        {title?.trim() && (
          <ListDescriptionButton
            listId={listId}
            text={title.trim()}
            showPrivacyNote={isModelConfigured()}
          />
        )}
        {hasFilters && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {searchElsewhereLinks({ title, filters, hideSeen }).map(({ label, href }) => (
              <Button key={label} asChild variant="outline" className="pointer-coarse:min-h-11">
                <Link href={href}>{label}</Link>
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <MovieGrid
      key={movies.map((m) => m.id).join(',')}
      collab={collab}
      initialMovies={movies}
      listId={listId}
      title={title}
      filters={filters}
      hasMore={hasMore}
      totalMovies={totalMovies}
      seenIds={seenIds}
      hideSeen={hideSeen}
    />
  );
}
