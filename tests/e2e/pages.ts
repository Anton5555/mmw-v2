/** Every signed-in page, with a member and a server where it shows club data. */
import {
  EVENTS,
  LISTS,
  MARKER,
  MEMBERS,
  movieTitle,
  type MemberKey,
  type ServerName,
} from './data';

interface SignedInPage {
  /** Under src/app/(authed): the smoke test fails for a page file not listed. */
  file: string;
  path: string;
  server: ServerName;
  member: MemberKey;
  heading: string | RegExp;
  /** Seeded text the page shows; never the viewer's own name. Null: no club data. */
  shows: string | null;
  /** Where the member ends up, when the page only redirects in this phase. */
  endsAt?: string;
  posters?: boolean;
}

const page = (
  file: string,
  path: string,
  heading: string | RegExp,
  shows: string | null,
  options: Partial<SignedInPage> = {}
): SignedInPage => ({
  file,
  path,
  heading,
  shows,
  server: 'season',
  member: 'abril',
  ...options,
});

const admin = { member: 'nadia' } as const;
const yearEnd = { server: 'yearEnd', member: 'clara' } as const;
const posters = { posters: true } as const;

export const PAGES: SignedInPage[] = [
  page('about', '/about', 'Sobre nosotros', null),
  page('calendar', '/calendar', 'Próximos eventos', EVENTS.later),
  page('home', '/home', 'Recomendación del día', EVENTS.today, posters),
  page('imdb-lta/admin', '/imdb-lta/admin', 'Votos', movieTitle(47), admin),
  page('imdb-lta/admin/trivia', '/imdb-lta/admin/trivia', 'Trivia', MEMBERS.emma.name, admin),
  page('imdb-lta/lote', '/imdb-lta/lote', /./, movieTitle(48), posters),
  page('imdb-lta/movie/[movieId]', '/imdb-lta/movie/41', movieTitle(41), movieTitle(41), posters),
  page('imdb-lta', '/imdb-lta', /./, movieTitle(48), posters),
  page('imdb-lta/ranking', '/imdb-lta/ranking', 'Ranking IMDB LTA', movieTitle(44), {
    ...yearEnd,
    ...posters,
  }),
  page('imdb-lta/rate', '/imdb-lta/rate', /./, movieTitle(41), posters),
  page('imdb-lta/resumen', '/imdb-lta/resumen', 'Resumen de la temporada', movieTitle(44), yearEnd),
  page('imdb-lta/stats', '/imdb-lta/stats', 'Tus estadísticas', `Drama ${MARKER}`),
  page('imdb-lta/trivia', '/imdb-lta/trivia', 'Trivia', MEMBERS.emma.name),
  page('lists/[id]', '/lists/1', LISTS.published, movieTitle(35), posters),
  page('lists/movie/[movieId]', '/lists/movie/35?listId=1', movieTitle(35), LISTS.published, posters),
  page('lists/new', '/lists/new', /./, MEMBERS.emma.name, admin),
  page('lists', '/lists', 'Listas', LISTS.published),
  page('mam/movie/[movieId]', '/mam/movie/1', movieTitle(1), `Reseña ${MARKER} de la 1`, posters),
  page('mam/my-list', '/mam/my-list', 'Mi Lista', movieTitle(2), posters),
  page('mam', '/mam', 'Míralas Antes de Morir', movieTitle(1), posters),
  page('mam/participant/[slug]', '/mam/participant/bruno', MEMBERS.bruno.name, movieTitle(1), posters),
  page('mam/special-mentions', '/mam/special-mentions', 'Menciones especiales', movieTitle(20), posters),
  page('miembro/[slug]', '/miembro/emma', MEMBERS.emma.name, movieTitle(44), posters),
  page('mi-podio', '/mi-podio', 'Mi podio', null),
  page('miembros', '/miembros', 'Miembros', MEMBERS.emma.name),
  page('oscars/admin', '/oscars/admin', 'Ediciones', `Nominada ${MARKER} A`, admin),
  page('oscars/archivo/[year]', '/oscars/archivo/2025', 'Oscalos 2025', MEMBERS.emma.name),
  page('oscars/archivo', '/oscars/archivo', 'Ediciones anteriores', MEMBERS.emma.name),
  page('oscars', '/oscars', 'Los Oscalos', `Nominada ${MARKER} A`),
  page('oscars/predictions', '/oscars/predictions', 'Predicciones', `Nominada ${MARKER} A`),
  page('oscars/results', '/oscars/results', 'Resultados 2026', MEMBERS.emma.name),
  page('que-veo', '/que-veo', '¿Qué veo hoy?', movieTitle(35), posters),
  page('year-tops/[type]', '/year-tops/top-10?year=2025', 'Top del Año', movieTitle(35), posters),
  page('year-tops/admin', '/year-tops/admin', /./, MEMBERS.emma.name, admin),
  page('year-tops/mi-top', '/year-tops/mi-top', 'Mi Top del Año 2026', null),
  page('year-tops/movie/[movieId]', '/year-tops/movie/35', movieTitle(35), movieTitle(35), posters),
  page('year-tops', '/year-tops', 'Top del año', null, posters),
];
