import { BOARD_ENABLED } from '@/lib/config/features';

export type NavItem = { title: string; url: string };

/** Sidebar sections in nav order. The board entry follows `BOARD_ENABLED`. */
export const navItems: NavItem[] = [
  { title: 'Listas', url: '/lists' },
  { title: 'Calendario', url: '/calendar' },
  ...(BOARD_ENABLED ? [{ title: 'Tablero', url: '/board' }] : []),
  { title: 'MAM', url: '/mam' },
  { title: 'IMDB LTA', url: '/imdb-lta' },
  { title: 'Top del Año', url: '/year-tops' },
  { title: 'Oscalos', url: '/oscars' },
];

export const aboutItem: NavItem = { title: 'Sobre la app', url: '/about' };
