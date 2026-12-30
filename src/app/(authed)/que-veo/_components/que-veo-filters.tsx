'use client';

import { CalendarDays, Clock, Film, Globe2 } from 'lucide-react';
import {
  parseAsArrayOf,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from 'nuqs';
import { MovieFilterChips } from '@/components/movie-filter-chips';
import { FilterCombobox, type FilterOption } from '@/components/ui/filter-combobox';
import { MOVIE_LENGTHS, NO_MOVIE_FILTERS, type MovieFilters } from '@/lib/movie-filters';
import { queVeoParams, queVeoRawFilters } from '@/lib/que-veo-filters';

const list = parseAsArrayOf(parseAsString).withDefault([]);

/**
 * Genre, country, decade and length on ¿Qué veo hoy?. URL params, resolved on the
 * server. Themes, director and exact years and minutes come from the text box and
 * show only as chips, with the values the server accepted.
 */
export function QueVeoFilterBar({
  genres,
  countries,
  decades,
  lengths,
  themes,
  accepted,
}: {
  genres: FilterOption[];
  countries: FilterOption[];
  decades: FilterOption[];
  lengths: FilterOption[];
  /** The stored keywords in the URL, with their names. Several can share one. */
  themes: FilterOption[];
  /** The URL filters the server accepted. */
  accepted: MovieFilters;
}) {
  const [params, setParams] = useQueryStates(
    {
      genero: list,
      pais: list,
      decada: list,
      duracion: parseAsStringLiteral(MOVIE_LENGTHS),
      tema: list,
      director: parseAsString,
      desde: parseAsInteger,
      hasta: parseAsInteger,
      minutosMin: parseAsInteger,
      minutosMax: parseAsInteger,
      // Back to the first page of every section: the set changes.
      pagina: parseAsInteger,
      paginaListas: parseAsInteger,
      paginaLta: parseAsInteger,
    },
    { shallow: false, scroll: false, history: 'replace', clearOnDefault: true }
  );

  const value = queVeoRawFilters(params);
  const onChange = (patch: Partial<MovieFilters>) =>
    void setParams({
      ...queVeoParams({ ...value, ...patch }),
      pagina: null,
      paginaListas: null,
      paginaLta: null,
    });

  const listFilters = [
    { key: 'genres', label: 'Género', options: genres, icon: <Film /> },
    { key: 'countries', label: 'País', options: countries, icon: <Globe2 /> },
    { key: 'decades', label: 'Década', options: decades, icon: <CalendarDays /> },
  ] as const;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {listFilters.map(({ key, label, options, icon }) => (
          <FilterCombobox
            key={key}
            options={options}
            selected={options.map((o) => o.value).filter((v) => value[key].includes(v))}
            onChange={(values) => onChange({ [key]: values })}
            groupLabel={label}
            icon={icon}
          />
        ))}
        <FilterCombobox
          options={lengths}
          selected={value.length ? [value.length] : []}
          // One choice: the newest pick replaces the previous one, and any exact minutes.
          onChange={(values) =>
            onChange({
              length: MOVIE_LENGTHS.find((length) => length === values.at(-1)) ?? null,
              minMinutes: null,
              maxMinutes: null,
            })
          }
          groupLabel="Duración"
          icon={<Clock />}
        />
      </div>

      <MovieFilterChips
        value={value}
        accepted={accepted}
        countries={countries}
        directorNames={accepted.directors}
        themes={themes}
        onChange={onChange}
        onClear={() => onChange(NO_MOVIE_FILTERS)}
      />
    </div>
  );
}
