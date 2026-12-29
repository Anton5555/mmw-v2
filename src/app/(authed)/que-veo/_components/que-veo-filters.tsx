'use client';

import { CalendarDays, Clock, Film, Globe2, X } from 'lucide-react';
import { parseAsArrayOf, parseAsInteger, parseAsString, useQueryStates } from 'nuqs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FilterCombobox, type FilterOption } from '@/components/ui/filter-combobox';

const list = parseAsArrayOf(parseAsString).withDefault([]);

type ListKey = 'genero' | 'pais' | 'decada';

/** Genre, country, decade and length on ¿Qué veo hoy?. URL params, resolved on the server. */
export function QueVeoFilterBar({
  genres,
  countries,
  decades,
  lengths,
}: {
  genres: FilterOption[];
  countries: FilterOption[];
  decades: FilterOption[];
  lengths: FilterOption[];
}) {
  const [params, setParams] = useQueryStates(
    {
      genero: list,
      pais: list,
      decada: list,
      duracion: parseAsString,
      // Back to the first page of every section: the set changes.
      pagina: parseAsInteger,
      paginaListas: parseAsInteger,
      paginaLta: parseAsInteger,
    },
    { shallow: false, scroll: false, history: 'replace', clearOnDefault: true }
  );

  const update = (values: Partial<Record<ListKey, string[] | null> & { duracion: string | null }>) =>
    void setParams({ ...values, pagina: null, paginaListas: null, paginaLta: null });

  const listFilters = [
    { key: 'genero', label: 'Género', options: genres, icon: <Film /> },
    { key: 'pais', label: 'País', options: countries, icon: <Globe2 /> },
    { key: 'decada', label: 'Década', options: decades, icon: <CalendarDays /> },
  ] as const;

  // Unknown URL values have no option, so they never show.
  const length = lengths.find((option) => option.value === params.duracion);
  const chips = [
    ...listFilters.flatMap(({ key, options }) =>
      options
        .filter((option) => params[key].includes(option.value))
        .map((option) => ({
          ...option,
          id: `${key}:${option.value}`,
          remove: () => update({ [key]: params[key].filter((v) => v !== option.value) }),
        }))
    ),
    ...(length
      ? [{ ...length, id: 'duracion', remove: () => update({ duracion: null }) }]
      : []),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {listFilters.map(({ key, label, options, icon }) => (
          <FilterCombobox
            key={key}
            options={options}
            selected={options.map((o) => o.value).filter((v) => params[key].includes(v))}
            onChange={(values) => update({ [key]: values })}
            groupLabel={label}
            icon={icon}
          />
        ))}
        <FilterCombobox
          options={lengths}
          selected={length ? [length.value] : []}
          // One choice: the newest pick replaces the previous one.
          onChange={(values) => update({ duracion: values.at(-1) ?? null })}
          groupLabel="Duración"
          icon={<Clock />}
        />
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <Badge
              key={chip.id}
              variant="secondary"
              className="flex items-center gap-1 bg-white/5 text-zinc-400"
            >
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
            onClick={() => update({ genero: null, pais: null, decada: null, duracion: null })}
          >
            Quitar filtros
          </Button>
        </div>
      )}
    </div>
  );
}
