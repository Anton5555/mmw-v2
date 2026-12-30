'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { FilterOption } from '@/components/ui/filter-combobox';
import {
  DECADE_OPTIONS,
  genreOptions,
  LENGTH_OPTIONS,
  type MovieFilters,
} from '@/lib/movie-filters';
import { cn } from '@/lib/utils';

type ValueKey = 'yearFrom' | 'yearTo' | 'minMinutes' | 'maxMinutes';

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
  type ListKey = 'genres' | 'countries' | 'decades' | 'directors';

  const listChips = (key: ListKey, options: FilterOption[]): Chip[] =>
    options
      .filter((option) => value[key].includes(option.value))
      .map((option) => ({
        id: `${key}:${option.value}`,
        label: option.label,
        remove: () => onChange({ [key]: value[key].filter((v) => v !== option.value) }),
      }));

  const length = LENGTH_OPTIONS.find((option) => option.value === value.length);

  const activeThemes = themes.filter((theme) => value.themes.includes(theme.value));
  const themeChips = [...new Set(activeThemes.map((theme) => theme.label))].map((label) => ({
    id: `themes:${label}`,
    label,
    remove: () => {
      const values = activeThemes.filter((t) => t.label === label).map((t) => t.value);
      onChange({ themes: value.themes.filter((v) => !values.includes(v)) });
    },
  }));

  const valueChip = (keys: ValueKey[], label: string): Chip[] =>
    accepted[keys[0]] !== null && value[keys[0]] === accepted[keys[0]]
      ? [
          {
            id: keys[0],
            label,
            remove: () => onChange(Object.fromEntries(keys.map((key) => [key, null]))),
          },
        ]
      : [];

  const { yearFrom, yearTo, minMinutes, maxMinutes } = accepted;

  const chips: Chip[] = [
    ...leading,
    ...listChips('genres', genreOptions(value.genres.map((name) => ({ name })))),
    ...listChips('countries', countries),
    ...listChips('decades', DECADE_OPTIONS),
    ...(length
      ? [{ id: 'length', label: length.label, remove: () => onChange({ length: null }) }]
      : []),
    ...themeChips,
    ...listChips(
      'directors',
      directorNames.map((name) => ({ value: name, label: name }))
    ),
    ...(yearFrom !== null && yearFrom === yearTo
      ? valueChip(['yearFrom', 'yearTo'], `Año ${yearFrom}`)
      : [
          ...valueChip(['yearFrom'], `Desde ${yearFrom}`),
          ...valueChip(['yearTo'], `Hasta ${yearTo}`),
        ]),
    ...valueChip(['minMinutes'], `Desde ${minMinutes} min`),
    ...valueChip(['maxMinutes'], `Hasta ${maxMinutes} min`),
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
