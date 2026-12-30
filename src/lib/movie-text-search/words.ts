/** Word lists of the parser. Lower case without accents. Server only. */

/** Adds the plural, so "biográficos" or "italianas" need no entry of their own. */
const withPlural = (word: string) => [word, /[aeiou]$/.test(word) ? `${word}s` : `${word}es`];

/** `a b c` per value, turned into word → value. */
export const byWord = <T extends string>(lists: Record<T, string>) =>
  new Map(
    (Object.entries(lists) as [T, string][]).flatMap(([value, words]) =>
      words
        .split(' ')
        .filter(Boolean)
        .flatMap(withPlural)
        .map((word) => [word, value] as const)
    )
  );

export const GENRE_WORDS = byWord({
  Horror: 'terror asustar asustarme asustarse asustarnos susto sustos cagazo miedo horror',
  Thriller: 'thriller suspenso suspense',
  Comedy:
    'comica comicas humor joda cagarme carcajadas comedia comedias divertida divertido graciosa gracioso reirme reirse reirnos reir risa',
  Action: 'pinas explosiones accion tiros peleas',
  Crime: 'policial policiales crimen noir',
  Romance: 'enamorados romanticona romantica romantico romanticas amor romance',
  'Science Fiction': 'scifi',
  Adventure: 'aventura aventuras',
  Mystery: 'misterio misterios',
  Fantasy: 'fantasia fantastica fantastico',
  Family: 'familiar familia chicos nenes infantil',
  Animation: 'dibujos animacion animada animadas animado dibujitos anime',
  History: 'historica historico',
  Documentary: 'documental documentales',
  War: 'guerra belica belico',
  Music: 'musical musicales musica',
  Western: 'western vaqueros cowboys',
  Drama: 'dramon lacrimogena conmovedora emotiva drama dramas dramatica llorar triste depresiva deprimente',
});

export const COUNTRY_WORDS = byWord({
  KR: 'coreana coreano coreanas surcoreana',
  AR: 'argentina argentino argentinas argentinos nacional',
  FR: 'francesa frances francia',
  IT: 'italiana italiano italia',
  JP: 'japonesa japones japon',
  ES: 'espanola espanol espana',
  MX: 'mexicana mexicano mexico',
  IR: 'irani iran',
  DE: 'alemana aleman alemania',
  SE: 'sueca sueco suecia',
  DK: 'danesa danes dinamarca',
  GB: 'inglesa ingles britanica britanico inglaterra',
  US: 'hollywood hollywoodense yanquis yanqui norteamericana estadounidense americana',
  BR: 'brasilera brasileno brasilena brasil',
  UY: 'uruguaya uruguayo uruguayas uruguay',
  CL: 'chilena chileno chile',
  CN: 'china chino',
  IN: 'india indio hindu',
  RU: 'rusa ruso rusia',
  SU: 'sovietica sovietico',
  AU: 'australiana australiano australia',
  CA: 'canadiense canada',
  PL: 'polaca polaco polonia',
  NO: 'noruega noruego',
  BE: 'belga belgica',
  IE: 'irlandesa irlandes irlanda',
  PT: 'portuguesa portugues portugal',
  TR: 'turca turco turquia',
  NL: 'holandesa holandes holanda',
  TW: 'taiwanesa taiwan',
  FI: 'finlandesa finlandia',
  GR: 'griega griego grecia',
  CO: 'colombiana colombia',
  PE: 'peruana peru',
  IL: 'israeli israel',
  TH: 'tailandesa tailandia',
  AT: 'austriaca austria',
  CH: 'suiza suizo',
  NZ: 'neozelandesa',
  HU: 'hungara hungria',
  IS: 'islandesa islandia',
  RO: 'rumana rumania',
  CZ: 'checa checo',
});

export const GENRE_PHRASES = {
  'viejo oeste': 'Western',
  'lejano oeste': 'Western',
  'ciencia ficcion': 'Science Fiction',
  'sci fi': 'Science Fiction',
  'cine negro': 'Crime',
};

export const THEME_PHRASES = {
  'blanco y negro': 'blackAndWhite',
  'viaje en el tiempo': 'timeTravel',
  'viajes en el tiempo': 'timeTravel',
  'viaje por el tiempo': 'timeTravel',
  'viajes por el tiempo': 'timeTravel',
  'viajar en el tiempo': 'timeTravel',
  'maquina del tiempo': 'timeTravel',
  'segunda guerra mundial': 'ww2',
  'segunda guerra': 'ww2',
} as const;

export const COUNTRY_PHRASES = {
  'hong kong': 'HK',
  'nueva zelanda': 'NZ',
  'corea del sur': 'KR',
  'estados unidos': 'US',
};

const SCANDINAVIA = ['DK', 'NO', 'SE'];
const NORDICS = ['DK', 'NO', 'SE', 'FI', 'IS'];
const LATIN_AMERICA = ['AR', 'BO', 'BR', 'CL', 'CO', 'CU', 'DO', 'MX', 'PE', 'PY', 'UY', 'VE'];
const ASIA = ['CN', 'HK', 'ID', 'IN', 'JP', 'KR', 'TH', 'TW', 'VN'];
const EUROPE = [
  'AT', 'BE', 'CH', 'CZ', 'DE', 'DK', 'ES', 'FI', 'FR', 'GB', 'GR', 'HU', 'IE', 'IS', 'IT',
  'NL', 'NO', 'PL', 'PT', 'RO', 'SE',
];

export const REGIONS = new Map<string, string[]>([
  ['escandinava', SCANDINAVIA],
  ['escandinavo', SCANDINAVIA],
  ['nordica', NORDICS],
  ['nordico', NORDICS],
  ['latinoamericana', LATIN_AMERICA],
  ['latinoamericano', LATIN_AMERICA],
  ['latina', LATIN_AMERICA],
  ['latino', LATIN_AMERICA],
  ['asiatica', ASIA],
  ['asiatico', ASIA],
  ['europea', EUROPE],
  ['europeo', EUROPE],
]);

export const DECADE_WORDS = new Map<string, number>([
  ['veinte', 1920], ['treinta', 1930], ['cuarenta', 1940], ['cincuenta', 1950],
  ['sesenta', 1960], ['setenta', 1970], ['ochenta', 1980], ['noventa', 1990],
  ['sesentosa', 1960], ['sesentoso', 1960], ['setentosa', 1970], ['setentoso', 1970],
  ['ochentosa', 1980], ['ochentoso', 1980], ['noventosa', 1990], ['noventoso', 1990],
]);

/** Words that are never a name or a typo of a filter word. */
export const STOP_WORDS = new Set(
  'una uno unos algo peli pelicula peliculas cine para que con los las del mas menos corta corto larga largo tipo nueva nuevo vieja viejo antes despues anos hora horas minutos media sobre quien toda todo pero ver sea rato noche domingo quiero dure gano liga dame'.split(
    ' '
  )
);

/** Words that say nothing about the movie: not left over for the model. */
export const FILLER_WORDS = new Set(
  'alguna alguno buena bueno buen este esta estos estas ganas mirar mire tenga tengan tengo haya sean fuera onda unas todos todas nada cosa cosas gente vieja gusta gustan gusten algun pasa pase esten filme filmes historia historias trate tire tirame recomendame dale hola porfa para algo hoy noche finde semana sabado viernes acompanado solo sola novia novio amigos ver muy bien medio poco mucho tan mas asesinos psico negro serie'.split(
    ' '
  )
);

/** A name is only read as a director's last name after one of these. */
export const BEFORE_DIRECTOR = new Set(['de', 'hermanos', 'por', 'tipo', 'como', 'estilo']);

/**
 * Director last names that are also everyday Spanish words ("una de casas").
 * These directors need the full name.
 */
export const COMMON_WORD_NAMES = new Set(
  'calera campos caro carreras carril casas cerda china combina cuerda franco gallego gallo guerra iglesia israel luna mayo mora moreno olivera orden palma parra plaza ramos romero salva santiago santos segura toro torres vermut'.split(
    ' '
  )
);

/** Words that ask for nothing by themselves, once the rest of a phrase is taken out. */
export const GLUE_WORDS = new Set(
  'a al algo de del el en la las lo los o peli pelicula peliculas pelis que quiero un una unas unos ver y'.split(
    ' '
  )
);
