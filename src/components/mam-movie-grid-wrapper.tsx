'use client';

import { useEffect, useState, ReactNode } from 'react';
import { MamSkeletonGrid } from './mam-skeleton-grid';
import { useMamMoviesParams } from '@/lib/hooks/useMamMoviesParams';
import { startTransition } from 'react';
import { catalogRawFilters, type CatalogParams } from '@/lib/catalog-filters';

type MamParams = CatalogParams & {
  title: string;
  imdb: string;
  participants: string[];
  disponible: 'pais' | 'servicios' | null;
  ocultarVistas: boolean;
  page: number;
  limit: number;
};

interface MamMovieGridWrapperProps {
  initialParams: MamParams;
  children?: ReactNode;
}

/** What the grid depends on. */
const paramsKey = (params: MamParams) =>
  JSON.stringify([
    params.title,
    params.imdb,
    params.participants,
    catalogRawFilters(params),
    params.disponible,
    params.ocultarVistas,
    params.page,
    params.limit,
  ]);

export function MamMovieGridWrapper({
  initialParams,
  children,
}: MamMovieGridWrapperProps) {
  const { params: clientParams } = useMamMoviesParams();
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

  // Show skeleton immediately when client params differ (user is filtering, URL hasn't updated yet)
  if (paramsDiffer) {
    return <MamSkeletonGrid />;
  }

  // Render children (server component) when params match
  return <>{children}</>;
}
