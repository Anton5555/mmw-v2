import { aboutItem, navItems } from '@/lib/nav-items';

export type PaletteCommand = {
  id: string;
  label: string;
  href: string;
  keywords: string[];
};

export type PaletteList = {
  id: number;
  name: string;
  status: 'OPEN' | 'CLOSED' | 'PUBLISHED';
};

/** Lowercase and strip accents, so "ano" matches "Año". */
function fold(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Substring match ignoring case and accents. An empty query matches nothing. */
export function matchesQuery(text: string, query: string) {
  const q = fold(query.trim());
  if (!q) return false;
  return fold(text).includes(q);
}

/**
 * Shortcuts for the Ctrl+K palette, in display order. The lote entry exists
 * only while ratings are open (`/imdb-lta/lote` redirects away otherwise); Mis
 * picks only for MAM participants.
 */
export function buildCommands({
  hasMamParticipant,
  ltaRatingOpen,
}: {
  hasMamParticipant: boolean;
  ltaRatingOpen: boolean;
}): PaletteCommand[] {
  const personal: PaletteCommand[] = [
    ...(hasMamParticipant
      ? [
          {
            id: 'mam-picks',
            label: 'Mis picks del MAM',
            href: '/mam/my-list',
            keywords: ['mam', 'mi lista', 'picks'],
          },
        ]
      : []),
    ...(ltaRatingOpen
      ? [
          {
            id: 'lta-lote',
            label: 'Lote actual de IMDB LTA',
            href: '/imdb-lta/lote',
            keywords: ['lote', 'puntuar', 'imdb lta'],
          },
        ]
      : []),
    {
      id: 'lta-rate',
      label: 'Revisar (IMDB LTA)',
      href: '/imdb-lta/rate',
      keywords: ['revisar', 'nominaciones', 'imdb lta'],
    },
    {
      id: 'year-top-mine',
      label: 'Mi Top del Año',
      href: '/year-tops/mi-top',
      keywords: ['top', 'mi top'],
    },
    {
      id: 'favorites-mine',
      label: 'Mi podio',
      href: '/mi-podio',
      keywords: ['podio', 'favoritas', 'casi entran'],
    },
    {
      id: 'oscars-predictions',
      label: 'Mis predicciones (Oscalos)',
      href: '/oscars/predictions',
      keywords: ['oscalos', 'oscars', 'predicciones', 'votar'],
    },
  ];

  const sections: PaletteCommand[] = [...navItems, aboutItem].map((item) => ({
    id: `nav:${item.url}`,
    label: item.title,
    href: item.url,
    keywords: [],
  }));

  // Personal shortcuts first, then the sections in nav order.
  return [...personal, ...sections];
}

export function filterCommands(commands: PaletteCommand[], query: string) {
  return commands.filter((c) =>
    matchesQuery(`${c.label} ${c.keywords.join(' ')}`, query)
  );
}

export function filterLists(lists: PaletteList[], query: string) {
  return lists.filter((l) => matchesQuery(l.name, query));
}
