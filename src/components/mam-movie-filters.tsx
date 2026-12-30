'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { FilterCombobox, type FilterOption } from '@/components/ui/filter-combobox';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { Loader2, Search, Users, X, SlidersHorizontal } from 'lucide-react';
import {
  ParticipantAvatar,
  getParticipantDisplayName,
} from './participant-avatar';
import { useMamMoviesParams } from '@/lib/hooks/useMamMoviesParams';
import { AvailabilityFilter } from '@/components/mam/availability-filter';
import { MamPrivacyNote, useMamDescriptionSearch } from '@/components/mam/description-search';
import { MovieFilterChips } from '@/components/movie-filter-chips';
import { MovieFilterSelects } from '@/components/movie-filter-selects';
import { catalogParams, catalogRawFilters } from '@/lib/catalog-filters';
import {
  countMovieFilters,
  genreOptions,
  NO_MOVIE_FILTERS,
  type MovieFilters,
} from '@/lib/movie-filters';
import { cn } from '@/lib/utils';

interface Participant {
  id: number;
  displayName: string;
  slug: string;
  userId?: string | null;
  user?: {
    image: string | null;
    name: string | null;
  } | null;
}

interface Genre {
  id: number;
  name: string;
}

interface Director {
  id: number;
  name: string;
}

interface MamMovieFiltersProps {
  participants: Participant[];
  genres: Genre[];
  directors: Director[];
  /** Named on the server, see `countryOptions`. */
  countries: FilterOption[];
  /** The URL filters the server accepted. */
  accepted: MovieFilters;
  /** The stored keywords in the URL, with their names. */
  themes: FilterOption[];
  /** Only the MAM page filters by availability; omit on pages that don't (the control is hidden). */
  watchCountry?: string | null;
  hasServices?: boolean;
  /** Only the MAM page reads the title box as a description on Enter. */
  descriptionSearch?: boolean;
  /** Say that a description may leave the app (only when the model is set up). */
  showPrivacyNote?: boolean;
}

const DESCRIPTION_PLACEHOLDER = 'Título, o qué tenés ganas de ver';

/** What the title box gains when it also takes a description. */
type DescriptionBox = Pick<
  React.ComponentProps<'input'>,
  'onKeyDown' | 'readOnly' | 'enterKeyHint' | 'aria-busy'
>;

function FiltersContent({
  descriptionBox,
  showPrivacyNote,
  participants,
  genres,
  directors,
  countries,
  watchCountry,
  hasServices,
  value,
  onChange,
  params,
  setParams,
}: {
  descriptionBox?: DescriptionBox;
  showPrivacyNote: boolean;
  participants: Participant[];
  genres: FilterOption[];
  directors: FilterOption[];
  countries: FilterOption[];
  watchCountry: string | null;
  hasServices: boolean;
  value: MovieFilters;
  onChange: (patch: Partial<MovieFilters>) => void;
  params: ReturnType<typeof useMamMoviesParams>['params'];
  setParams: ReturnType<typeof useMamMoviesParams>['setParams'];
}) {
  return (
    <div className="space-y-8 pb-10">
      {/* Section: Text Search */}
      <div className="space-y-3">
        <label className="text-sm text-zinc-400">
          Búsqueda directa
        </label>
        <div className={cn('grid gap-2', !descriptionBox && 'grid-cols-2')}>
          <Input
            placeholder={descriptionBox ? DESCRIPTION_PLACEHOLDER : 'Título'}
            className="bg-zinc-800/50 border-0 rounded-xl h-12 text-sm"
            value={params.title}
            onChange={(e) => setParams({ title: e.target.value, page: 1 })}
            {...descriptionBox}
          />
          <Input
            placeholder="IMDB ID"
            className="bg-zinc-800/50 border-0 rounded-xl h-12 text-sm"
            value={params.imdb}
            onChange={(e) => setParams({ imdb: e.target.value, page: 1 })}
          />
        </div>
        {descriptionBox && showPrivacyNote && <MamPrivacyNote />}
        {descriptionBox && (
          <p role="status" className="text-xs text-zinc-400 empty:sr-only">
            {descriptionBox.readOnly ? 'Buscando…' : ''}
          </p>
        )}
      </div>

      {watchCountry && (
        <div className="space-y-3">
          <label className="text-sm text-zinc-400">Disponibilidad</label>
          <AvailabilityFilter
            value={params.disponible}
            onChange={(disponible) => setParams({ disponible, page: 1 })}
            country={watchCountry}
            hasServices={hasServices}
            className="flex-wrap"
          />
        </div>
      )}

      {/* Section: Selectors in a Grid */}
      <div className="space-y-4">
        <label className="text-sm text-zinc-400">
          Categorías y créditos
        </label>
        <div className="flex flex-col gap-3">
          {/* Participantes */}
          <div className="flex items-center justify-between p-1 bg-zinc-800/30 rounded-2xl border border-border/60">
            <FilterCombobox
              options={participants.map((p) => ({
                value: p.slug,
                label: getParticipantDisplayName(p),
              }))}
              selected={params.participants}
              onChange={(values) => {
                setParams({ participants: values, page: 1 });
              }}
              placeholder="Buscar participantes..."
              emptyMessage="No se encontraron participantes."
              groupLabel="Participantes"
              icon={<Users className="h-4 w-4" />}
              className="w-full justify-start h-12 border-0"
            />
          </div>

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

export function MamMovieFilters({
  participants,
  genres,
  directors,
  countries,
  accepted,
  themes,
  watchCountry = null,
  hasServices = false,
  descriptionSearch = false,
  showPrivacyNote = false,
}: MamMovieFiltersProps) {
  const { params, setParams } = useMamMoviesParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { search, isPending } = useMamDescriptionSearch();

  const descriptionBox: DescriptionBox | undefined = descriptionSearch
    ? {
        enterKeyHint: 'search',
        readOnly: isPending,
        'aria-busy': isPending,
        onKeyDown: (event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          const text = event.currentTarget.value;
          search(text, {
            // A title: the box keeps filtering by it.
            onTitle: () => {
              if (text !== text.trim()) void setParams({ title: text.trim(), page: 1 });
            },
            onDescription: () => setDrawerOpen(false),
          });
        },
      }
    : undefined;

  const value = catalogRawFilters(params);
  const onChange = (patch: Partial<MovieFilters>) =>
    void setParams({ ...catalogParams({ ...value, ...patch }), page: 1 });

  const genreList = genreOptions(genres);
  const directorList = directors.map((d) => ({ value: d.name, label: d.name }));

  const participantChips = participants
    .filter((p) => params.participants.includes(p.slug))
    .map((participant) => ({
      id: `participant:${participant.slug}`,
      label: getParticipantDisplayName(participant),
      icon: <ParticipantAvatar participant={participant} size="sm" />,
      remove: () =>
        void setParams({
          participants: params.participants.filter((s) => s !== participant.slug),
          page: 1,
        }),
    }));

  // Count active filters for badge
  const activeFiltersCount =
    (params.title ? 1 : 0) +
    (params.imdb ? 1 : 0) +
    params.participants.length +
    countMovieFilters(accepted) +
    (params.disponible ? 1 : 0);

  const filtersContent = (
    <FiltersContent
      participants={participants}
      genres={genreList}
      directors={directorList}
      countries={countries}
      watchCountry={watchCountry}
      hasServices={hasServices}
      value={value}
      onChange={onChange}
      params={params}
      setParams={setParams}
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
            {descriptionSearch && (
              <p role="status" className="sr-only">
                {isPending ? 'Buscando…' : ''}
              </p>
            )}
            {/* Main Search Input */}
            <Input
              placeholder={
                descriptionSearch ? DESCRIPTION_PLACEHOLDER : 'Buscar por título o IMDB...'
              }
              value={params.title}
              onChange={(e) => {
                setParams({ title: e.target.value, page: 1 });
              }}
              className="bg-transparent border-0 focus-visible:ring-0 text-white placeholder:text-muted-foreground min-w-0 flex-1 text-sm h-8"
              {...descriptionBox}
            />

            <AvailabilityFilter
              value={params.disponible}
              onChange={(disponible) => setParams({ disponible, page: 1 })}
              country={watchCountry}
              hasServices={hasServices}
              className="shrink-0"
            />

            {/* Clear All Button (Only shows if activeFilters > 0) */}
            {activeFiltersCount > 0 && (
              <Button
                variant="ghost"
                onClick={() =>
                  setParams({
                    title: '',
                    imdb: '',
                    participants: [],
                    ...catalogParams(NO_MOVIE_FILTERS),
                    disponible: null,
                    page: 1,
                  })
                }
                className="h-8 w-8 p-0 rounded-sm hover:bg-red-500/10 hover:text-red-500 ml-2"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Second row: the controls do not fit next to the search box. */}
          <div className="-mx-3 flex flex-wrap items-center gap-2">
            <FilterCombobox
              options={participants.map((p) => ({
                value: p.slug,
                label: getParticipantDisplayName(p),
              }))}
              selected={params.participants}
              onChange={(values) => {
                setParams({ participants: values, page: 1 });
              }}
              placeholder="Participantes"
              emptyMessage="No se encontraron participantes."
              groupLabel="Participantes"
              icon={<Users className="h-3.5 w-3.5" />}
              className="border-0 bg-transparent rounded-sm hover:bg-secondary"
            />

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

      {descriptionSearch && showPrivacyNote && params.title.trim() && (
        <MamPrivacyNote className="-mt-5 mb-8 hidden md:block" />
      )}

      <MovieFilterChips
        value={value}
        accepted={accepted}
        countries={countries}
        directorNames={directorList.map((d) => d.value)}
        themes={themes}
        leading={participantChips}
        onChange={onChange}
        onClear={() =>
          void setParams({
            participants: [],
            ...catalogParams(NO_MOVIE_FILTERS),
            page: 1,
          })
        }
        className="-mt-3 mb-6 md:-mt-5"
      />
    </>
  );
}
