export type NavItem = { title: string; url: string };

/** Sidebar sections in nav order. */
export const navItems: NavItem[] = [
  { title: '¿Qué veo?', url: '/que-veo' },
  { title: 'Listas', url: '/lists' },
  { title: 'Calendario', url: '/calendar' },
  { title: 'MAM', url: '/mam' },
  { title: 'IMDB LTA', url: '/imdb-lta' },
  { title: 'Top del Año', url: '/year-tops' },
  { title: 'Oscalos', url: '/oscars' },
];

export const aboutItem: NavItem = { title: 'Sobre la app', url: '/about' };

/** Whether `pathname` is the section at `url` or a page inside it. */
export function isNavItemActive(pathname: string | null, url: string) {
  return pathname === url || !!pathname?.startsWith(`${url}/`);
}

/** Tabs of the mobile bottom bar (below `lg`); everything else lives under "Más". */
export const mobileTabItems: NavItem[] = [
  { title: 'Inicio', url: '/home' },
  { title: '¿Qué veo?', url: '/que-veo' },
  { title: 'MAM', url: '/mam' },
  { title: 'IMDB LTA', url: '/imdb-lta' },
];
