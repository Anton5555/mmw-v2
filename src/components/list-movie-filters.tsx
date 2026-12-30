'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { FilterOption } from '@/components/ui/filter-combobox';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { Loader2, Search, X, SlidersHorizontal } from 'lucide-react';
import { useListMoviesParams } from '@/lib/hooks/useListMoviesParams';
import {
  DESCRIPTION_PLACEHOLDER,
  descriptionBoxProps,
  DescriptionPrivacyNote,
  type DescriptionBox,
} from '@/components/description-search';
import { useListDescriptionSearch } from '@/components/list-description-search';
import { MovieFilterChips } from '@/components/movie-filter-chips';
import { MovieFilterSelects } from '@/components/movie-filter-selects';
import { catalogParams, catalogRawFilters } from '@/lib/catalog-filters';
import {
  countMovieFilters,
  genreOptions,
  NO_MOVIE_FILTERS,
  type MovieFilters,
} from '@/lib/movie-filters';

interface Genre {
  id: number;
  name: string;
}

interface Director {
  id: number;
  name: string;
}

interface ListMovieFiltersProps {
  listId: number;
  genres: Genre[];
  directors: Director[];
  /** Named on the server, see `countryOptions`. */
  countries: FilterOption[];
  /** The URL filters the server accepted. */
  accepted: MovieFilters;
  /** The stored keywords in the URL, with their names. */
  themes: FilterOption[];
  /** Say that a description may leave the app (only when the model is set up). */
  showPrivacyNote?: boolean;
}

function FiltersContent({
  descriptionBox,
  showPrivacyNote,
  genres,
  directors,
  countries,
  value,
  onChange,
  title,
  onTitleChange,
}: {
  descriptionBox: DescriptionBox;
  showPrivacyNote: boolean;
  genres: FilterOption[];
  directors: FilterOption[];
  countries: FilterOption[];
  value: MovieFilters;
  onChange: (patch: Partial<MovieFilters>) => void;
  title: string;
  onTitleChange: (title: string) => void;
}) {
  return (
    <div className="space-y-8 pb-10">
      {/* Section: Text Search */}
      <div className="space-y-3">
        <label className="text-sm text-zinc-400">
          Búsqueda directa
        </label>
        <div className="grid grid-cols-1 gap-2">
          <Input
            placeholder={DESCRIPTION_PLACEHOLDER}
            className="bg-zinc-800/50 border-0 rounded-xl h-12 text-sm"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            {...descriptionBox}
          />
        </div>
        {showPrivacyNote && <DescriptionPrivacyNote />}
        <p role="status" className="text-xs text-zinc-400 empty:sr-only">
          {descriptionBox.readOnly ? 'Buscando…' : ''}
        </p>
      </div>

      {/* Section: Selectors in a Grid */}
      <div className="space-y-4">
        <label className="text-sm text-zinc-400">
          Categorías y créditos
        </label>
        <div className="flex flex-col gap-3">
          <MovieFilterSelects
            value={value}
            genres={genres}
            directors={directors}
            countries={countries}
            onChange={onChange}
            inDrawer
          />
        </div>
      </div>
    </div>
  );
}

export function ListMovieFilters({
  listId,
  genres,
  directors,
  countries,
  accepted,
  themes,
  showPrivacyNote = false,
}: ListMovieFiltersProps) {
  const { params, setParams } = useListMoviesParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { search, isPending } = useListDescriptionSearch(listId);
  const descriptionBox = descriptionBoxProps({
    search,
    isPending,
    onTrimmedTitle: (title) => void setParams({ title }),
    onDescription: () => setDrawerOpen(false),
  });

  const value = catalogRawFilters(params);
  const onChange = (patch: Partial<MovieFilters>) =>
    void setParams(catalogParams({ ...value, ...patch }));

  const genreList = genreOptions(genres);
  const directorList = directors.map((d) => ({ value: d.name, label: d.name }));

  // Count active filters for badge
  const activeFiltersCount = (params.title ? 1 : 0) + countMovieFilters(accepted);

  const filtersContent = (
    <FiltersContent
      genres={genreList}
      directors={directorList}
      countries={countries}
      value={value}
      onChange={onChange}
      title={params.title}
      onTitleChange={(title) => void setParams({ title })}
      descriptionBox={descriptionBox}
      showPrivacyNote={showPrivacyNote}
    />
  );

  return (
    <>
      {/* Mobile: Drawer with trigger button */}
      <div className="mb-6 md:hidden">
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
          <DrawerTrigger asChild>
            <button
              type="button"
              className="flex h-12 w-full items-center gap-3 rounded-sm border border-border bg-card px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 ease-out hover:bg-white/[0.06] active:scale-[0.98]"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
              <span className="flex-1 text-left">Filtros</span>
              {activeFiltersCount > 0 && (
                <Badge
                  variant="secondary"
                  className="px-2 py-0.5 text-xs shrink-0"
                >
                  {activeFiltersCount}
                </Badge>
              )}
            </button>
          </DrawerTrigger>
          <DrawerContent className="max-h-[85dvh] bg-card border-t border-border">
            <DrawerHeader className="text-left pb-4">
              <DrawerTitle className="text-white">Filtros</DrawerTitle>
            </DrawerHeader>
            <div className="px-4 pb-6 overflow-y-auto overscroll-contain">{filtersContent}</div>
          </DrawerContent>
        </Drawer>
      </div>

      {/* Desktop: Multi-Select Command Bar */}
      <div className="sticky top-[calc(4rem+env(safe-area-inset-top,0px))] z-20 mb-8 hidden md:block">
        <div className="space-y-2 rounded-sm border border-border bg-card px-5 py-2">
          <div className="flex items-center gap-3">
            {isPending ? (
              <Loader2 className="w-5 h-5 text-muted-foreground shrink-0 animate-spin" aria-hidden />
            ) : (
              <Search className="w-5 h-5 text-muted-foreground shrink-0" />
            )}
            <p role="status" className="sr-only">
              {isPending ? 'Buscando…' : ''}
            </p>
            {/* Main Search Input */}
            <Input
              placeholder={DESCRIPTION_PLACEHOLDER}
              value={params.title}
              onChange={(e) => {
                setParams({ title: e.target.value });
              }}
              className="bg-transparent border-0 focus-visible:ring-0 text-white placeholder:text-muted-foreground min-w-0 flex-1 text-sm h-8"
              {...descriptionBox}
            />

            {/* Clear All Button (Only shows if activeFilters > 0) */}
            {activeFiltersCount > 0 && (
              <Button
                variant="ghost"
                onClick={() =>
                  setParams({
                    title: '',
                    ...catalogParams(NO_MOVIE_FILTERS),
                  })
                }
                className="h-8 w-8 p-0 rounded-sm hover:bg-red-500/10 hover:text-red-500 ml-2"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Second row, as on MAM. */}
          <div className="-mx-3 flex flex-wrap items-center gap-2">
            <MovieFilterSelects
              value={value}
              genres={genreList}
              directors={directorList}
              countries={countries}
              onChange={onChange}
            />
          </div>
        </div>
      </div>

      {showPrivacyNote && params.title.trim() && (
        <DescriptionPrivacyNote className="-mt-5 mb-8 hidden md:block" />
      )}

      <MovieFilterChips
        value={value}
        accepted={accepted}
        countries={countries}
        directorNames={directorList.map((d) => d.value)}
        themes={themes}
        onChange={onChange}
        onClear={() => void setParams(catalogParams(NO_MOVIE_FILTERS))}
        className="-mt-3 mb-6 md:-mt-5"
      />
    </>
  );
}
