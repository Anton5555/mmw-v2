/**
 * Themes the parser knows. `words` are how a member says them (lower case, no
 * accents); `keywords` are the TMDB keywords stored in `Movie.keywords`, any of
 * which counts; `label` is what the chip says. Server only: keep it out of
 * client components.
 */
export const THEMES = {
  samurai: { label: 'Samuráis', words: 'samurais samurai', keywords: ['samurai'] },
  serialKiller: { label: 'Asesinos seriales', words: 'seriales', keywords: ['serial killer'] },
  court: {
    label: 'Juicios',
    words: 'juicio juicios abogados abogado tribunal tribunales',
    keywords: ['courtroom drama', 'courtroom', 'trial', 'murder trial', 'lawyer'],
  },
  superhero: { label: 'Superhéroes', words: 'superheroes superheroe', keywords: ['superhero'] },
  detective: {
    label: 'Detectives',
    words: 'detective detectives investigador',
    keywords: ['detective', 'private detective', 'police detective'],
  },
  monster: {
    label: 'Monstruos',
    words: 'monstruo monstruos criatura criaturas',
    keywords: ['monster', 'giant monster'],
  },
  zombie: {
    label: 'Zombis',
    words: 'zombie zombies zombi zombis',
    keywords: ['zombie', 'zombie apocalypse'],
  },
  heist: {
    label: 'Robos',
    words: 'robo robos atraco atracos asalto ladrones',
    keywords: ['heist', 'robbery', 'bank robbery'],
  },
  revenge: { label: 'Venganza', words: 'venganza venganzas vengarse', keywords: ['revenge'] },
  ghost: {
    label: 'Fantasmas',
    words: 'fantasma fantasmas embrujada embrujadas',
    keywords: ['ghost', 'haunted house', 'haunting'],
  },
  biography: {
    label: 'Biográficas',
    words: 'biopic biografia biografica biografico',
    keywords: ['biography', 'biographical drama'],
  },
  psychological: {
    label: 'Psicológicas',
    words: 'psicologico psicologica',
    keywords: ['psychological thriller', 'psychological horror', 'psychological drama'],
  },
  roadTrip: { label: 'Viajes en ruta', words: 'viaje viajes ruta', keywords: ['road trip'] },
  blackAndWhite: { label: 'Blanco y negro', words: '', keywords: ['black and white'] },
  christmas: { label: 'Navidad', words: 'navidad navidena navideno', keywords: ['christmas'] },
  vampire: { label: 'Vampiros', words: 'vampiro vampiros', keywords: ['vampire'] },
  teen: {
    label: 'Adolescentes',
    words: 'adolescente adolescentes secundaria',
    keywords: ['teenager', 'high school', 'teen movie', 'teenage girl', 'teenage boy'],
  },
  prison: { label: 'Cárcel', words: 'carcel presos prision', keywords: ['prison', 'prison escape'] },
  boxing: { label: 'Boxeo', words: 'boxeo boxeador boxeadores', keywords: ['boxing', 'boxer'] },
  football: { label: 'Fútbol', words: 'futbol', keywords: ['football (soccer)'] },
  space: {
    label: 'Espacio',
    words: 'espacio espacial astronautas',
    keywords: ['space', 'space travel', 'astronaut', 'spacecraft'],
  },
  alien: {
    label: 'Extraterrestres',
    words: 'aliens extraterrestres alienigenas',
    keywords: ['alien', 'alien invasion', 'alien life-form', 'alien contact'],
  },
  dystopia: { label: 'Distopía', words: 'distopia distopica distopico', keywords: ['dystopia'] },
  witch: { label: 'Brujas', words: 'brujas bruja', keywords: ['witch', 'witchcraft'] },
  mafia: {
    label: 'Mafia',
    words: 'mafia mafiosos mafioso gangsters',
    keywords: ['mafia', 'gangster'],
  },
  spy: { label: 'Espías', words: 'espias espia espionaje', keywords: ['spy', 'espionage'] },
  timeTravel: {
    label: 'Viajes en el tiempo',
    // Read by phrase only ("viajes en el tiempo"): "tiempo" alone is mostly about time.
    words: '',
    keywords: ['time travel', 'time loop'],
  },
  ww2: { label: 'Segunda Guerra Mundial', words: 'nazis nazi', keywords: ['world war ii', 'nazi'] },
  lgbt: { label: 'LGBT', words: 'gay lesbica lgbt queer', keywords: ['lgbt', 'gay theme', 'lesbian'] },
  dog: { label: 'Perros', words: 'perro perros', keywords: ['dog'] },
  robot: { label: 'Robots', words: 'robots robot', keywords: ['robot'] },
  shark: { label: 'Tiburones', words: 'tiburones tiburon', keywords: ['shark', 'shark attack'] },
  pirate: { label: 'Piratas', words: 'piratas pirata', keywords: ['pirate'] },
  dictatorship: {
    label: 'Dictadura',
    words: 'dictadura',
    keywords: ['dictatorship', 'military dictatorship', 'argentinian dictatorship'],
  },
  halloween: { label: 'Halloween', words: 'halloween', keywords: ['halloween'] },
  plane: { label: 'Aviones', words: 'avion aviones', keywords: ['airplane'] },
  train: { label: 'Trenes', words: 'tren trenes', keywords: ['train'] },
  gore: { label: 'Gore', words: 'gore sangrienta sangriento sangre', keywords: ['gore', 'blood and gore', 'splatter'] },
  slasher: { label: 'Slasher', words: 'slasher', keywords: ['slasher'] },
} as const satisfies Record<string, { label: string; words: string; keywords: readonly string[] }>;

export type ThemeId = keyof typeof THEMES;

const LABELS = new Map<string, string>(
  Object.values(THEMES).flatMap(({ label, keywords }) => keywords.map((k) => [k, label]))
);

/** Spanish name of a stored keyword. One the parser does not know shows in English. */
export const themeLabel = (keyword: string) => LABELS.get(keyword) ?? keyword;
