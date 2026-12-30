'use client';

import { useEffect, useState, ReactNode } from 'react';
import { startTransition } from 'react';
import { useListMoviesParams } from '@/lib/hooks/useListMoviesParams';
import { catalogRawFilters, type CatalogParams } from '@/lib/catalog-filters';

type ListParams = CatalogParams & { title: string };

interface ListMovieGridWrapperProps {
  initialParams: ListParams;
  children?: ReactNode;
}

/** What the grid depends on. */
const paramsKey = (params: ListParams) =>
  JSON.stringify([params.title, catalogRawFilters(params)]);

export function ListMovieGridWrapper({
  initialParams,
  children,
}: ListMovieGridWrapperProps) {
  const { params: clientParams } = useListMoviesParams();
  const [renderedParams, setRenderedParams] = useState(initialParams);

  // Update rendered params when server params (initialParams) change
  // This happens after URL updates and server re-renders
  useEffect(() => {
    if (paramsKey(initialParams) !== paramsKey(renderedParams)) {
      startTransition(() => {
        setRenderedParams(initialParams);
      });
    }
  }, [initialParams, renderedParams]);

  // Check if client params differ from rendered params (user is typing/filtering)
  const paramsDiffer = paramsKey(clientParams) !== paramsKey(renderedParams);

  // Show loading state immediately when client params differ (user is filtering, URL hasn't updated yet)
  if (paramsDiffer) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-4">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className="aspect-[2/3] bg-zinc-800/50 rounded-lg animate-pulse"
          />
        ))}
      </div>
    );
  }

  // Render children (server component) when params match
  return <>{children}</>;
}
