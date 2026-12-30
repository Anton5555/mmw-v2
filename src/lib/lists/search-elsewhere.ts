import { catalogParams } from '@/lib/catalog-filters';
import type { MovieFilters } from '@/lib/movie-filters';
import { queVeoParams } from '@/lib/que-veo-filters';
import { serializeMam, serializeQueVeo } from '@/lib/searchParams';

/** The same search outside the list, offered when the list has nothing for it. */
export function searchElsewhereLinks({
  title,
  filters,
  hideSeen,
}: {
  title?: string;
  filters: MovieFilters;
  hideSeen: boolean;
}) {
  const mam = {
    label: 'Buscar en MAM',
    href: serializeMam('/mam', {
      title: title ?? '',
      ...catalogParams(filters),
      ocultarVistas: hideSeen,
    }),
  };
  // ¿Qué veo? has no title search.
  if (title) return [mam];
  return [
    mam,
    {
      label: 'Buscar en ¿Qué veo?',
      href: serializeQueVeo('/que-veo', { disponible: 'pais', ...queVeoParams(filters) }),
    },
  ];
}
