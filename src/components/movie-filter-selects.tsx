'use client';

import { CalendarDays, Clock, Film, Globe2, User } from 'lucide-react';
import { FilterCombobox, type FilterOption } from '@/components/ui/filter-combobox';
import { DECADE_OPTIONS, LENGTH_OPTIONS, type MovieFilters } from '@/lib/movie-filters';

/** Genre, director, country, decade and length on the MAM and list filter bars. */
export function MovieFilterSelects({
  value,
  genres,
  directors,
  countries,
  onChange,
  inDrawer = false,
}: {
  value: MovieFilters;
  genres: FilterOption[];
  directors: FilterOption[];
  countries: FilterOption[];
  onChange: (patch: Partial<MovieFilters>) => void;
  /** The phone drawer stacks full width controls. */
  inDrawer?: boolean;
}) {
  const selects = [
    {
      label: 'Géneros',
      search: 'Buscar géneros...',
      empty: 'No se encontraron géneros.',
      options: genres,
      selected: value.genres,
      icon: <Film />,
      change: (genres: string[]) => onChange({ genres }),
    },
    {
      label: 'Directores',
      search: 'Buscar directores...',
      empty: 'No se encontraron directores.',
      options: directors,
      selected: value.directors,
      icon: <User />,
      change: (directors: string[]) => onChange({ directors }),
    },
    {
      label: 'Países',
      search: 'Buscar países...',
      empty: 'No se encontraron países.',
      options: countries,
      selected: value.countries,
      icon: <Globe2 />,
      change: (countries: string[]) => onChange({ countries }),
    },
    {
      label: 'Década',
      search: 'Buscar décadas...',
      empty: 'No se encontraron décadas.',
      options: DECADE_OPTIONS,
      selected: value.decades,
      icon: <CalendarDays />,
      change: (decades: string[]) => onChange({ decades }),
    },
    {
      label: 'Duración',
      search: 'Buscar duración...',
      empty: 'No se encontraron opciones.',
      options: LENGTH_OPTIONS,
      selected: value.length ? [value.length] : [],
      icon: <Clock />,
      // One choice: the newest pick replaces the previous one, and any exact minutes.
      change: (values: string[]) =>
        onChange({
          length: LENGTH_OPTIONS.find((o) => o.value === values.at(-1))?.value ?? null,
          minMinutes: null,
          maxMinutes: null,
        }),
    },
  ];

  return selects.map(({ label, search, empty, options, selected, icon, change }) => {
    const combobox = (
      <FilterCombobox
        key={label}
        options={options}
        // Values with no option (a hand-edited URL) are ignored, so they do not count.
        selected={selected.filter((v) => options.some((o) => o.value === v))}
        onChange={change}
        placeholder={search}
        emptyMessage={empty}
        groupLabel={label}
        icon={icon}
        className={
          inDrawer
            ? 'w-full justify-start h-12 border-0'
            : 'border-0 bg-transparent rounded-sm hover:bg-secondary'
        }
      />
    );
    return inDrawer ? (
      <div
        key={label}
        className="flex items-center justify-between p-1 bg-zinc-800/30 rounded-2xl border border-border/60"
      >
        {combobox}
      </div>
    ) : (
      combobox
    );
  });
}
