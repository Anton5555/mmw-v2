'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { FilterOption } from '@/components/ui/filter-combobox';
import { nameMovieFilters, type MovieFilters } from '@/lib/movie-filters';
import { cn } from '@/lib/utils';

type Chip = { id: string; label: string; icon?: ReactNode; remove: () => void };

/**
 * The active movie filters as removable chips, with "Quitar filtros". A chip shows
 * while the URL still has its value, so removing it is instant. Unknown URL values
 * never show.
 */
export function MovieFilterChips({
  value,
  accepted,
  countries,
  directorNames,
  themes,
  leading = [],
  onChange,
  onClear,
  className,
}: {
  /** What the URL has now. */
  value: MovieFilters;
  /** The values the server accepted. */
  accepted: MovieFilters;
  /** Countries and directors the page can name, so a new pick shows at once. */
  countries: FilterOption[];
  directorNames: string[];
  /** The stored keywords in the URL, with their names. Several can share one. */
  themes: FilterOption[];
  /** Page filters that are not movie filters, shown first. */
  leading?: Chip[];
  onChange: (patch: Partial<MovieFilters>) => void;
  onClear: () => void;
  className?: string;
}) {
  // Years and minutes show once the server accepted what the URL has.
  const shown = <Key extends 'yearFrom' | 'yearTo' | 'minMinutes' | 'maxMinutes'>(key: Key) =>
    value[key] === accepted[key] ? accepted[key] : null;

  const chips: Chip[] = [
    ...leading,
    ...nameMovieFilters(
      {
        ...value,
        yearFrom: shown('yearFrom'),
        yearTo: shown('yearTo'),
        minMinutes: shown('minMinutes'),
        maxMinutes: shown('maxMinutes'),
      },
      { countries, directorNames, themes }
    ).map(({ id, label, without }) => ({ id, label, remove: () => onChange(without) })),
  ];

  if (chips.length === 0) return null;

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {chips.map((chip) => (
        <Badge
          key={chip.id}
          variant="secondary"
          className="flex items-center gap-1 bg-white/5 text-zinc-400"
        >
          {chip.icon}
          <span className="text-xs">{chip.label}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Quitar ${chip.label}`}
            className="-my-1 -mr-1.5 ml-0.5 size-7 rounded-sm p-0 pointer-coarse:size-8"
            onClick={chip.remove}
          >
            <X className="size-3.5" />
          </Button>
        </Badge>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="pointer-coarse:h-10"
        onClick={onClear}
      >
        Quitar filtros
      </Button>
    </div>
  );
}
