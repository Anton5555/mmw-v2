# Business logic

**Verified** in this working tree. Scoring constants live next to the code so a doc and a magic number cannot drift quietly: IMDB LTA numbers are in `src/lib/validations/imdb-lta.ts`.

MAM, year tops, user lists, Oscars, and IMDB LTA are different games. Do not reuse one feature's points as another's.

## MAM (Míralas Antes de Morir)

Each `MamParticipant` has at most one `MamPick` per movie.

| Pick | `score` | `isSpecialMention` |
| --- | --- | --- |
| Top pick | 5 | false |
| Normal pick | 1 | false |
| Special mention (MAMción) | 0 | true |

The main grid (`getMamMovies`) shows movies with `mamTotalPicks > 0`, hides special-mention rows from the pick list, and sorts by `mamTotalPoints` desc, then `mamTotalPicks` desc, then title. Personal lists do the same exclusion.

The country filter (`getMamCountriesWithMovieCounts`) only counts movies with `mamTotalPicks > 0`, so it matches the main grid.

The search box on the MAM and Top del Año grids matches title or original title; `tt` plus digits, even a partial ID, matches the IMDb ID instead. It combines with the phone's separate IMDB ID filter (both must match).

`/mam/special-mentions` lists movies that have at least one special mention. It does not require `mamTotalPicks > 0`.

`pnpm mam:refresh-scores` recomputes the cached columns from **every** `MamPick` row, including special mentions. Because those rows score 0, they do not add points, but they do increase `mamTotalPicks` and lower `mamAverageScore`. `mamRank` is then a dense rank of movies with `mamTotalPicks > 0`, ordered by points, pick count, title.

A comment in `src/lib/api/mam.ts` says a movie that only has special mentions does not count toward `mamTotalPicks`. That is not what `scripts/refresh-mam-scores.ts` does. Treat the script as the writer of those columns.

Import order and file names: [MAM_IMPORT.md](MAM_IMPORT.md). After any pick or review SQL, run `mam:refresh-scores` or ranks stay stale.

## Movie filters

¿Qué veo hoy?, the MAM grids (`/mam`, `/mam/my-list`, `/mam/special-mentions`) and each list share one set of filters, and they mean the same everywhere (`src/lib/movie-filters.ts`):

- **Genres:** a movie must have **all** of them (Comedia and Romance is a romantic comedy).
- **Countries, decades, themes, directors:** **any** of them. Countries are production countries, decades go by release year, themes are stored TMDB keywords.
- **Length:** one choice, "Hasta 90 min", "Hasta 2 horas" (both include the limit) or "Más de 2 horas". Picking one replaces any exact minutes.
- **Exact years and minutes:** both ends included. A movie with no stored length never matches a length or minutes filter.

Filters only narrow a page: which movies belong to MAM, a list or a member's picks does not change, and they combine with title, IMDb ID, participant, availability and "Ocultar las que vi". Genres and countries show in Spanish. Theme, exact years and exact minutes have no control: they come from the URL (on ¿Qué veo hoy? and MAM, also from [the text box](#text-box)) and show as chips. Active filters show as removable chips under the bar, with "Quitar filtros". Unknown URL values are ignored.

Filters live in the URL. MAM and lists use `genre`, `country` and `director` (several), so old links keep working; ¿Qué veo hoy? uses `genero`, `pais` and `director` (one). All three use `decada`, `duracion`, `tema`, `desde`, `hasta`, `minutosMin` and `minutosMax`.

## Year tops (Top del Año)

Stored pick types: `TOP_10`, `BEST_SEEN`, `WORST_3`.

The route `best-and-worst` is not a stored type. It selects movies that appear in both `TOP_10` and `WORST_3` for that year.

Points, applied at import (by `scripts/import-year-top-data.ts`, since removed; see git history): rank 1 of a `TOP_10` or `WORST_3` entry is 2 points (`isTopPosition`); every other pick, including all `BEST_SEEN`, is 1. Community pages sort by `YearTopMovieStats.totalPoints`.

If a `MamParticipant` slug matches, year-top import reuses that `userId`. **Unverified** beyond the import scripts' own comments and the Jan 2026 import chats: confirm the mapping table in that script (git history) before relying on a specific nickname.

### Year top submissions (from 2026)

Members build their list in the app at `/year-tops/mi-top`: **Top 10** (ranked, 10 max), **Mejor vista** (one movie, optional, any release year) and **Peores** (1 to 3, ranked). The same movie cannot be in Top 10 and Peores; Top 10 and Mejor vista may share one. There is no release-year check.

Each year has a `YearTopSeason` (`OPEN`, `CLOSED`, `PUBLISHED`). Years without a row (2022-2025, imported) count as published. An admin opens a year (optional soft deadline), closes it, reopens it (from `CLOSED` only) and publishes it (from `CLOSED` only). Picks are saved as the member edits, only while `OPEN`; the deadline does not block anyone, only an admin closing does. Rank is stored in `YearTopPick.position` (null for imported picks).

Opening a year is refused when that year already has imported picks (no season row), or when it is not later than the latest season. Publish derives points from the stored rank (`position` 1 of Top 10 or Peores is 2 points); the `isTopPosition` flag only decides for imported picks without a position. One member's pick writes are serialized with a row lock, so two quick saves cannot both take rank 1 or exceed the limits.

Visibility: picks of a year that is not published are never shown to anyone (community pages, available years, participants, movie detail, the card posters on `/year-tops`). Publish computes `YearTopMovieStats` for the year in one transaction with the points above. The season admin panel lives on `/year-tops/admin` (admins only; `/year-tops` has just a link to it). It shows only who has a complete list (10 in Top 10), an incomplete one or none, never the picks. No Telegram posts.

**Drag and drop** (while `OPEN`): a member can drag a movie by its grip handle. Top 10 and Peores reorder by drag; a movie from Borrador drops into Top 10, Mejor vista or Peores at the chosen spot. A drag from Top 10 to Peores (or back) moves the pick; into or out of Mejor vista it copies it (a drop on Mejor vista replaces the current one). A full list refuses the drop (nothing is pushed out). A drop on Borrador removes the pick from its list and keeps the movie in Borrador, in one save. The buttons stay the keyboard and touch way and do the same things, except that the X only removes the pick (it does not save the movie in Borrador); drags go through `placePick` (and `movePickToDraft` for a drop on Borrador), which share their checks with the button path (`addPick`, `movePick`, `removePick`).

**Borrador**: each member has a private draft list per year (`YearTopDraft`): any number of movies, unranked, never counted, never shown to anyone else, admins included. A draft movie can be moved into a pick list in one tap; removing it from a pick list leaves it in the draft. Drafts can be edited while the season is `OPEN` or `CLOSED`, and are read-only for their owner after `PUBLISHED`.

A member without a `YearTopParticipant` gets one on first save, linked by `userId`; the slug is their `MamParticipant` slug when free, otherwise one made from their name.

## User lists

A `List` is a named set of movies (`MovieList`), with optional Letterboxd URL, image, and tags. Creation (`create-list.ts`, `/lists/new`) is limited to `session.user.role === 'admin'`. Lists come in two modes, **Lista abierta** and **Lista completa**, described below. The complete mode pastes IMDb ids and resolves them (TMDB); movie lookups are separate from IMDB LTA nominations.

### Collaborative lists

Every list has a `status`: `OPEN`, `CLOSED` or `PUBLISHED`, and new lists have an `ownerId` (a member, usually whoever had the idea; `createdBy` is filled with the owner's name so "Pedido por" keeps working). Lists created before this feature are `PUBLISHED` with no owner and are read-only.

An admin creates a list in one of two modes (`/lists/new`), and both require picking the owner:

- **Lista abierta**: starts `OPEN`, no movies required (at most one example movie), Letterboxd URL optional (stored as `''`).
- **Lista completa**: today's IMDb-id paste, created `PUBLISHED`.

The movie picker (`MovieSearch`: Crear lista, the open-list panel, Top del Año, Mi podio) searches our movies by name first. With no match, it searches TMDB by name on its own; with matches, a "¿No está? Buscar en TMDB" row at the end does it on demand. TMDB needs at least 3 characters, and results already shown from our database are hidden. A TMDB result is imported only when picked, and one without an IMDb id can't be added. Pasting an IMDb id and pressing Enter still works. The nominación extra picker searches the same way with its own list (below). The phase-1 nomination builder stays DB-only.

Telegram posts for open lists (announcement, each add, close, approve) are described under [Telegram](#telegram).

Who can do what (`src/lib/lists/permissions.ts`, checked in every action):

| Action | OPEN | CLOSED | PUBLISHED |
| --- | --- | --- | --- |
| Add movie | any member | owner, admin | nobody |
| Remove movie | the member who added it, admin | owner, admin | nobody |
| Close | admin | - | - |
| Reopen | - | admin | - |
| Approve | - | owner, admin | - |

There is no per-person limit. Status changes are conditional on the current status (`OPEN->CLOSED`, `CLOSED->OPEN`, `CLOSED->PUBLISHED`), so a stale click changes nothing. A published list cannot be reopened. Adding a movie already in the list is a clean error. Movies on open and closed lists show "Agregada por {name}" (`MovieList.addedById`).

Listas shows all lists; open ones carry the badge **Abierta** and closed ones **En revisión**. Only `PUBLISHED` lists appear in the home lists row, the daily spotlight, and the "en listas" section of movie detail. Adding to a list only creates `Movie` rows; it never touches MAM, nominations or scores.

A list page can be searched by title and narrowed with the [movie filters](#movie-filters), and "load more" keeps both. The title box also takes a description (see [Text box](#text-box)). When a list that has filters, a title or "Ocultar las que vi" on shows nothing, it offers "Buscar en MAM" and "Buscar en ¿Qué veo?" with the same movie filters. MAM also gets the title and keeps the seen movies hidden if they were. ¿Qué veo? opens with all services, keeps only the first director (it takes one), and is not offered for a title, because it has no title search.

## Vistas

A member marks any movie as seen ("La vi" in the movie detail page and sheet, and an eye button on MAM, list and Top del Año poster cards). Unmarking deletes the row (`MovieSeen`, unique per user and movie). IMDB LTA screens (other than the shared movie detail) and Oscar nominees have no seen control.

- **Private titles, public counts.** A member's seen movie ids are only loaded for that member (`getSeenMovieIds(session.user.id)`). Another member's profile may show counts only (`getSeenProgress`). No API or page returns or lists another member's seen movies, and there is no per-movie "N la vieron".
- **Separate from IMDB LTA and MAM picks.** Rating or skipping in IMDB LTA does not mark or unmark a movie, no LTA table is read for progress, and a MAM pick does not mark it seen either.
- **Progress.** Top MAM is movies with `mamTotalPicks > 0` and `mamRank <= 100`; `mamRank` is a dense rank, so ties can make the real denominator more than 100 (the copy then says "del top 100 MAM"). MAM is movies with `mamTotalPicks > 0`. A list counts all its `MovieList` rows, whatever its status.
- **Several at once.** "Seleccionar" on every MAM grid (main grid, Menciones especiales, participant pages, Mi lista), list grids (any status) and Top del Año grids starts a selection mode. It only marks: unmarking stays one movie at a time. Only movies loaded on screen and not yet seen can be picked ("Seleccionar todas" picks all of those), at most 1000 per save, and the selection does not carry over to another page or filter.
- **Filter.** "Ocultar las que vi" (`ocultarVistas`) on the MAM grid and list grid removes the member's own seen movies, resolved on the server from the session. A MAM grid page past the last one (as after marking all of it) goes to the last page with results, keeping the filters.

## Dónde verla

The movie detail (page and sheet) shows where the movie can be watched in the viewer's country: subscription, free, free with ads, rent. Buying is not shown or stored. Data is TMDB watch providers (by JustWatch) and the section credits JustWatch. The country is `User.watchCountry` (ISO 3166-1 alpha-2), which each member picks in the profile dialog from `WATCH_COUNTRY_CODES` (`src/lib/watch-countries.ts`). Null means `AR`. The country shows with its flag. The section is hidden when the movie has no stored options for that country. In each group (subscription, free, free with ads, rent) the section lists the member's own services (`User.streamingProviderIds`) first with a yellow ring ("En tus servicios: {nombre}"), then a thin divider and the other providers dimmed; the divider and dimming only appear when a group has both parts, and a member with no picked services sees the section as before.

Only tracked countries are stored: every distinct `watchCountry` plus `AR`. `/api/cron/watch-providers` refreshes a batch (default 150) of the movies synced longest ago, never-synced first. It also fills a movie's genres, directors or countries from TMDB when it has none of that kind, and never changes a kind that already has some. A new member country appears on a movie the next time the cron reaches it.

### En las tarjetas de Revisar

On `/imdb-lta/rate`, the Quiero ver and No vistas cards show compact "Dónde verla" logos in the member's country: subscription, free and free with ads, deduped, in that order. The row shows at most 5 logos plus "+N". The member's own services (`User.streamingProviderIds`) are always shown, first and marked with a yellow ring ("En tus servicios: {nombre}"); the rest follow after a thin divider, dimmed. With no picked services, or none of them among the movie's providers, the row has no divider and no dimming. A movie with only rent shows "Ver dónde alquilarla", linking to its detail. A movie with no stored row for the member's country shows nothing. Por votar and Ya puntuadas have no row. Only providers actually in `streamingProviderIds` are highlighted. This row is a highlight, not the availability rule: it still lists every subscription, free and ads provider.

### Mis servicios and ¿Qué veo hoy?

Each member can pick the streaming services they have (`User.streamingProviderIds`, TMDB provider ids, saved from the profile dialog). The pickable list is TMDB's list for the member's country, with providers that carry club movies first. Ids the saved country does not offer are dropped on save (kept if TMDB was down at save time and the member already had them). A member with no country is treated as `AR`, and the picker says so.

What counts as available (stored offers, in the member's country): subscription (`FLATRATE`), free and free with ads. Rent never counts and buying is not stored. With services picked, a movie qualifies only through one of those services, whatever the offer kind (subscription, free or free with ads): a free or ads offer on a provider the member did not pick does not count. The ¿Qué veo hoy? page and the MAM "En mis servicios" filter share this rule. With none picked, any subscription, free or ads offer in the country counts.

`/que-veo` ("¿Qué veo hoy?") lists, for the signed-in member, three sections, each paged with "Ver más" (24 per page, up to 20 pages):

1. **Del top MAM:** MAM movies (`mamTotalPicks > 0`, by rank).
2. **De las listas:** movies of `PUBLISHED` lists (newest list first). Movies already in the MAM section are not repeated.
3. **De IMDB LTA:** movies whose batch state is `released`, as in `loadMovieBatchStates`: in at least one `CLOSED` batch and not in the `OPEN` batch. Newest closed batch first (`ImdbLtaBatch.number` desc), then `position`. Movies only in the open lote, and locked candidates, are excluded, and movies already in the MAM or lists sections are not repeated. The section shows movies only: no scores, rating counts or rankings, so score visibility (hidden until `RATING_CLOSED`) is untouched.

**Seen movies are hidden by default** in every section, and on the home card. "Seen" means the member marked the movie **La vi** (`MovieSeen`) or has an `ImdbLtaRating` for it; a movie marked "No vista" (`ImdbLtaSkip`) still shows. The switch "Mostrar las que ya vi" (`mostrarVistas`, default off) shows them again. The member's own ids come from the session user and are passed into the cached queries as arguments; the MAM grid keeps its own `ocultarVistas`, which counts only "La vi". Rating a movie in IMDB LTA invalidates the `seen:<userId>` tag.

**Filters** follow [Movie filters](#movie-filters). They only narrow each section and its total: availability, seen movies and which IMDB LTA movies are released do not change, and a filter never brings back an open-lote or locked movie. ¿Qué veo hoy? keeps them in the URL as `genero`, `pais`, `director` (one name), `decada`, `duracion`, `tema`, `desde`, `hasta`, `minutosMin` and `minutosMax`. "Ver más", the seen switch and the "todos los servicios" and "mis servicios" links keep them, and changing one returns every section to its first page. The home card is not filtered.

**The text box** ("¿Qué tenés ganas de ver?") turns a phrase into those filters: see [Text box](#text-box). A new search replaces the previous filters and keeps the services scope and the seen switch.

"Elegí por mí" picks one loaded movie from the three sections at random. The MAM grid has the same idea as the `disponible` filter (Disponible en {país} / En mis servicios). Availability is only as fresh as the watch-providers cron.

## Text box

On ¿Qué veo hoy? ("¿Qué tenés ganas de ver?"), in the title box of `/mam` and of each list, and from [Ctrl+K](#búsqueda-y-atajos-ctrlk), a phrase of up to 200 characters turns into [movie filters](#movie-filters), shown as removable chips. The database finds the movies, so nothing can be invented. The text is not stored or logged. On ¿Qué veo hoy? it never goes in the URL; on MAM and lists what is typed is in the URL as `title` until it is read as a description.

1. The app's own parser reads the phrase first (genres, countries, regions, decades, years, length, directors and common themes, ignoring accents). If it reads everything, nothing leaves the app.
2. The text goes to Gemma on Cloudflare Workers AI when it is delicate (see 3), when words are left over, a word matched only by a typo guess, or nothing was found, with only the lists of allowed genres and countries: no member names, ids, seen movies or scores. On ¿Qué veo hoy? the box says so ("Si no alcanza con nuestro buscador, el texto se procesa con Cloudflare. No se guarda."), only when the key is set; MAM and lists have their own line, below.
3. The parser barely interprets negation. A phrase with a word of negation or dislike ("no", "ni", "sin", "nada", "menos", "odio", "poca"...) is delicate, and the parser reads no filter from it. The exceptions are simple forms. "Que no sea [de] X", "sin X", "nada de X" and "ni X" (X is a genre, country, theme, director, decade, age or length, joined by "ni"/"o") exclude X, only at the very end of the phrase and with no other negation: "una comedia que no sea francesa". "Que no dure más de N", "no más de N", "no pase de N", "no muy larga" (120) and "no tengo mucho tiempo" or "poco tiempo" (100) set a maximum.
4. For a delicate phrase the model decides everything, except that what a simple form excluded never comes back and a maximum it set wins. An empty answer means no filter.
5. Otherwise what the parser read exactly stays: its years, decades, length and director win, and countries it read are not widened. In both cases themes are the parser's plus up to three of the model's keywords that some movie has, and the model's genres count only when it gives no such keyword. A typo guess counts only where the model says nothing about it. The model's years beat its decades, more than three decades are a range, and a range whose ends are the wrong way round (years or minutes) is dropped.
6. Each member gets 20 model searches per 24 hours for the whole app, ¿Qué veo hoy? (Ctrl+K included), MAM and lists together (`que-veo-search:<userId>` in `appRateLimit`); only searches that need the model count. Over the limit or when it cannot be checked, after 8 seconds, on any error, on an invalid answer or with no key set, the app uses what the parser found, including a typo guess only for a word of six letters or more that is one letter off. If nothing was found: "No entendimos la búsqueda. Probá con los filtros."

Limits of the box:

- Exclusions do not narrow. Filters cannot say "not", so "sin terror" only keeps Horror out of the chips; horror movies can still be listed.
- Without the model a delicate phrase finds nothing, wanted filters included: "quiero acción, no me gustan las románticas".
- Only the simple forms are remembered as excluded. Anything else ruled out depends on the model reading it right, and a dislike said with no word of negation ("terror, mejor otra cosa") is not noticed.
- A country list from the model longer than 30 (an "everything except" answer) is dropped.
- A country no movie comes from is ignored, and the other filters still apply.
- A director whose last name is an everyday Spanish word (Casas, Luna, Toro) needs the full name.
- Mood, "parecido a" and endings ("que termine mal") have no filter, and plots are not searched.
- A theme needs a stored keyword, and one word can add a filter the member did not mean; the chip removes it.
- Cloudflare's free allowance is 10,000 neurons a day for the whole club (about 5 per search). Over it, searches fall back to the parser.

**On MAM** the title box keeps filtering by title or IMDb ID while the member types (that text is in the URL as `title`, as always), and nothing else is read. A description is read only on purpose: with Enter, or with the button "Buscar «…» como descripción" of an empty result.

- The server first looks for a MAM movie that the title search finds, whatever the other filters. If there is one, the title search stays and nothing is sent anywhere (from the button, a notice says that other filters hide it).
- Otherwise what was understood replaces the movie filters and the participants, empties the title and IMDb ID boxes and closes the phone filter drawer. "Ocultar las que vi" and availability stay unless the text sets them.
- Read inside the app and removed before anything else: "que no vi", "que no haya visto" and "sin ver" turn on "Ocultar las que vi"; "en mis servicios" (and "que tenga en mis servicios") picks "En mis servicios", only for a member who picked services; "las que votó X", "las que eligió X" and "de la lista de X" set the participant filter, where X is a participant's display name, slug or linked user's name in full, ignoring accents and case. An unknown name is ignored.
- The privacy line ("Si buscás por descripción y no alcanza con nuestro buscador, el texto se procesa con Cloudflare.") shows only when the key is set: under the desktop bar while the title box has text, always under the title box in the phone drawer, and by the button of the empty result on phones.
- A text that is only an IMDb ID is never read as a description ("No entendimos la búsqueda. Probá con los filtros."): it is not sent and not counted. The same on ¿Qué veo hoy?.
- A late answer is ignored if the member picked a filter or cleared the search meanwhile.
- "Mi lista", special mentions and participant pages keep the title search alone.

**On a list** the box works as on MAM (Enter or the button, never while typing; the same privacy line), with these differences:

- "Title matches" means a movie of this list, whatever the other filters. A title found only in another list does not count.
- "Que no vi", "que no haya visto" and "sin ver" turn on "Ocultar las que vi". Lists have no participant or availability filter, so "las que votó X" (and the other forms) and "en mis servicios" are taken out of the text and ignored. If nothing else is left: "No entendimos la búsqueda. Probá con los filtros."
- The app adds nothing about the list to what the model gets (not its name, id or movies): only the typed text, without member names. A list name the member types is ordinary text, except right after "de la lista de", where the next word is dropped as an unknown name ("de la lista de terror" loses "terror").

**Member names never reach the model**, from any page. The names are those of every account (name and slug, banned ones too), every MAM participant and every Top del Año participant (display name and slug). Taken out of what is sent: each word of a name and its "s" or "es" plural, two or more words of one name written together, and words that together spell a name word, unless they are part of a director's full name. If the names cannot be read, nothing is sent and the parser answers alone. A text with nothing left to ask is not sent and not counted.

## Home

`/home` shows, in this order: the "now" card, "Recomendación del día" with "Próximos eventos", ¿Qué veo hoy?, the small IMDB LTA card and the lists. Phones and desktops have the same sections in the same order.

The **"now" card** shows one thing the member can do, the first of these (`pickHomeNow`, `src/lib/home/now.ts`):

1. **Lote:** the IMDB LTA phase is `RATING_OPEN`, a batch is `OPEN` and the member has not rated or marked "no vista" all of its movies. It shows the posters, "Votaste X de N" and "Votar el lote".
2. **Event:** an event of today or tomorrow (Argentina dates), of any type. Today goes before tomorrow. On the same day, events that are not a birthday or anniversary go first, and otherwise the order of "Próximos eventos" holds. An event of today stays all day, also after its time. The card shows "Hoy" or "Mañana" (the Argentina day), the time as in [Calendar](#calendar) ("(hora argentina)" for a member on Argentina's clock; none for an event at 00:00, which has no chosen time) and "Abrir en Discord", or "Ver calendario" without a Discord event.
3. **Open list:** the newest `OPEN` list the member has added no movie to (`getOpenListToFill`), with "Agregar películas". Movies that others added do not count.

With none of these there is no card, and the recommendation and events lead the page.

**Lists:** the 5 newest `PUBLISHED` lists (by date, then id), and "Ver todas" → `/lists`. With more than 5, a sixth card, "Redescubrí una lista", shows one of the older lists: the same all day (unless a list is published that day), the next one the day after. With no published list the section is hidden.

`/home?verified=true` (the email verification link) shows a success toast.

## Home spotlight

`getDailyContentType` rotates by `seed % 3` of the Argentina calendar date (`America/Argentina/Buenos_Aires`): movie, list, participant. Movie days pick among `mamRank <= 100`. The curator line prefers a non-special-mention MAM pick that has a review. The row is stored (as UTC midnight of that date) and is create-only: it is never overwritten, so the same date does not reshuffle. The daily cron ensures a row exists for Argentina today and tomorrow, so a late or skipped run is harmless. If today's row is still missing, home shows the most recent earlier row; the empty card appears only when the table has no rows.

## Calendar

`Event.year` null means the event repeats every year on `month`/`day`. Typed with `EventType`.

The event form takes and shows Argentina time ("Hora de Argentina"), with the same moment in the member's own time below it when their date or clock differ. Date-only types (birthday, anniversary) have no time. Changing an event to one clears its year and time; switching back in the form restores the last picked date and time, or the stored ones. An event stays on its Argentina day in the grid, the lists, "Hoy" and "Mañana". The day popover, "Próximos eventos" and the home card show a member whose clock or date differs their own time, "20:00 hs (tu hora)", naming their day when it is another one ("01:00 hs del 15 mar (tu hora)"). A yearly event is converted on its next date (in the day popover, on the date opened), so summer time is right. An event at 00:00 Argentina time (no time chosen) shows no time.

The evening before an event, at 22:00 `America/Argentina/Buenos_Aires`, the daily job posts the next day's events to the club group (`TELEGRAM_CHAT_ID`), with times in Argentina time. One message per event date: an event added after that date's message was sent is not announced. With no events nothing is posted. A second call at 22:20 retries a failed post, and announces events added after a 22:00 call that found none. The site remains the place events are edited.

"Próximos eventos" (`/home` and `/calendar`) shows the five events that come next, counting from today's date in Argentina. A yearly event whose date has passed counts for next year. Events on the same day go by their saved time, so one left at 00:00 (no time chosen) goes first; birthdays and anniversaries, which have none, go last. A yearly event on 29 February shows on 28 February in non-leap years, and any other day a month does not have shows on that month's last day. The month grid and the Telegram messages match the exact day, so they skip it in those years.

An hour before a `DISCORD`, `IN_PERSON` or `OTHER` event with a time and a year, the club group gets a reminder, one message per event: the clock time in Argentina ("Hoy a las 21:00", or "A las 00:30" when the event falls on the next date), the title, the description and, for a synced `DISCORD` event, the Discord link. The job runs every 5 minutes, so it arrives 55 to 60 minutes before. A late or missed call still sends while the event has not started, and an event created less than an hour ahead is reminded on the next call. Events at exactly 00:00 Argentina time (no time chosen) get no reminder. Birthdays, anniversaries and events without a year get none either.

### Discord events

A `DISCORD` event has a **Crear en Discord** control, on by default for new events. With it on, the app also creates a scheduled event in the club's Discord server, in the one configured voice channel, visible to server members only. Any member can do this; as for the rest of the calendar, only the event's creator can edit, delete or retry. Existing events stay out of Discord until their creator turns the control on.

- **A time is required.** 00:00 Argentina time means "no time chosen". With the control on, a missing time, 00:00 or a past time is refused (**Elegí una hora futura para crearlo en Discord**), in the form and on the server. The one exception: an event already in Discord whose start time is unchanged can still be edited after it started.
- **The app is the source of truth.** Edits and deletes go to Discord; changes made in Discord are not read back, and the next edit in the app overwrites them. If the event was deleted, cancelled or ended in Discord, that edit creates a new one. Turning the control off, or changing the type, deletes the Discord event.
- **Started events** are not modified in Discord. Moving one to a new future time creates a new Discord event.
- **A failure never blocks the calendar.** The event is saved, edited or deleted anyway and the member sees a warning. After a failed create or edit (or a failed delete from turning the control off), the creator gets **Reintentar en Discord**. A create that got no answer may still have worked: before creating again, turning the control off or deleting the event, the app looks for that leftover (same bot, title, channel and start, not held by another calendar event) and reuses or deletes it. If deleting the app event fails in Discord, the warning asks the member to delete it in Discord by hand.
- Discord allows 100 characters in the title and 1000 in the description; longer text is cut with "…" in Discord only.
- An event with a Discord event shows **Abrir en Discord** in the day popover and next events, on the calendar and the home page (today's and future events), and in both Telegram messages: the evening events message and the one-hour reminder. The link only works for members of the server.
- Without the three `DISCORD_*` variables the control and retry are hidden, no link is shown and Discord is never called.

## Oscalos

One `OscarBallot` per user per edition. A second submit hits the unique constraint and is rejected. The ballot must pick every category.

The edition must be `isActive`. If `ceremonyDate` is set, submit closes 3 hours before that instant. The ceremony time is shown in Argentina time, labelled "(hora de Argentina)". The results page and the blocked form show a member whose date or clock differ their own, labelled "(tu hora)"; the server's error stays in Argentina time, and ballot dates are Argentina days.

An edition with no categories cannot be voted: `/oscars` shows "Todavía no están las nominaciones" and `submitBallotAction` returns `{ ok: false, error }`.

Setup (`/oscars/admin`, admin only): the admin pastes JSON in the `data/oscars_2026.json` format, previews it (movies resolved through TMDB, unmatched ones flagged) and saves. A new edition is created **inactive**; **Activar** makes it the only active one (an edition with no categories cannot be activated), so the previous results stay visible until then. Categories and nominees can be replaced (same year, save again) only while the edition has **zero ballots**; after the first ballot they are frozen. The ceremony date stays editable, entered in Argentina time (UTC-3) and stored as UTC. Category order is the JSON order; the category name is kept as written in the JSON and the slug is derived from it. Every edition action calls `updateTag('oscars')`.

`/oscars/predictions` aggregates picks before winners exist. `/oscars/results` is the leaderboard. `OscarBallot.score` is written when an admin sets `OscarCategory.winnerId` (`set-winners.ts`). Ties share a rank. Live updates use Supabase Realtime once the ceremony time has passed.

Ballots are not editable. That is intentional, not a missing update action.

Archive: `/oscars/archivo` lists past editions and `/oscars/archivo/[year]` shows one (leaderboard as `score/categoriesWithWinner`, per-category winner and hit count, and each member's ballot with hits and misses via `?miembro=<userId>`). An edition is **closed** when `ceremonyDate` is set and not in the future, or it is inactive with no `ceremonyDate` (`isEditionClosed` in `src/lib/api/oscars-archive.ts`, the only place the rule lives). An inactive edition with a future ceremony date is a draft or paused, so it stays open. Only closed editions that have at least one ballot are in the archive, and per-member picks are shown only for them; an open edition's `/oscars/archivo/[year]` is a 404. An edition with no winners set is listed as "Sin resultados cargados". Any action that creates or changes editions must call `updateTag('oscars')`.

## IMDB LTA

Community ranking of movies nominated by members. UI labels: Nominaciones, Lote actual, Revisar, Ranking, Admin, Trivia.

### What counts

- A nomination does not add ranking points. It only puts the movie in the candidate set.
- A rating is an integer 0–10. One row per `(userId, movieId)`. Submitting again updates it.
- A movie qualifies for the official ranking with at least 5 distinct ratings (`IMDB_LTA_MIN_RATINGS_TO_QUALIFY`).
- Order: average desc, then rating count desc, then title (`es`). Only **released** batch movies are included. Locked and open-batch movies stay off the list.
- Nomination count is not a sort key.
- There is no Bayesian average, reputation weight, or nomination bonus (extra ranking points for being nominated). The original plan forbade those, and this tree still does not have them. The nominación extra window below adds candidates; it adds no points.

### Who may rate

`canUserRateMovie`: the movie has at least one nomination, and its batch state is not `locked`. Any member may rate it, including the only nominator, and including a movie they nominated. Callers also require phase `RATING_OPEN` (`assertRatingPhaseOpen`).

The older "shared unlock / solo nominator cannot rate" rule is **historical**. See [DECISIONS.md](DECISIONS.md).

### Phases and the nomination deadline

Phase changes are admin actions. Nothing auto-advances because "enough people voted".

Nomination writes require `NOMINATION_OPEN` **and** a calendar date on or before 6 Nov 2026 in `America/Argentina/Buenos_Aires` (`IMDB_LTA_NOMINATION_DEADLINE`). After that date, writes stop even if the phase is still open. The phase does not flip by itself. The open window is labeled **Para los rezagados**. List length is 25–50 titles (`IMDB_LTA_MIN_NOMINATIONS`, `IMDB_LTA_MAX_NOMINATIONS`).

An October 31 deadline was an earlier cutoff. It is **historical**.

### Nominación extra (bonus window)

A one-shot side window inside `RATING_OPEN`. It is an overlay on `ImdbLtaConfig` (`bonusNominationOpenedAt`, `bonusNominationEndsAt`, `bonusNominationClosedAt`), not a fifth phase. Rating and lote rotation keep running. Code: `src/lib/api/imdb-lta-bonus.ts`.

- An admin opens it from `/imdb-lta/admin` (only while `RATING_OPEN`). When to open it, e.g. about halfway through the lotes, is the admin's call; nothing checks progress.
- It ends on a fixed date, `IMDB_LTA_BONUS_ENDS_AT` (31 Dec 2026, 23:59 in `America/Argentina/Buenos_Aires`), whichever day it is opened. After that date, opening it is refused. Status is derived: inactive → open → expired (after `endsAt`) → closed.
- The deadline is soft. After `endsAt`, adds are refused, but the window stays "expired" until an admin presses **Cerrar subfase**. Closing is allowed from open or expired.
- One round per season. Once `bonusNominationOpenedAt` is set, Abrir is refused, even after close.
- Eligible: users with at least one `PHASE1` nomination. Nobody else can join, and no list is created here.
- Each eligible user adds exactly one movie, saved as a `BONUS` row (`ImdbLtaNomination.source`). It is final: there is no remove or swap. It may take a list past 50.
- The movie must have no nomination from anyone, including movies that never reached a lote. The search marks those as "Ya está en el pool".
- The picker finds movies by name like `MovieSearch`: our database first; TMDB on its own when there is no match (Enter with a name we do not have does the same), otherwise a last row "¿No está? Buscar en TMDB". TMDB needs at least 3 characters, is never searched for an IMDb id, and hides results already listed from our database. A TMDB pick is imported, then checked against the pool: an already nominated movie is shown disabled, any other opens the confirm dialog. Nothing is nominated without the dialog.
- Bonus adds run under a Postgres advisory lock, so two people cannot grab the same movie and nobody gets two picks.
- Phase-1 add, remove and Guardar stay closed (`assertNominationPhaseOpen`).
- Members see the picker on Lote and Revisar while it is open. After picking, they see their locked movie. If the deadline passes before they pick, they see one line saying so.
- Admins see the extra picks on `/imdb-lta/admin` under **Películas sumadas** (movie, who picked it and when, newest first), while the window is open, expired or closed. No scores. Members do not get this list.
- A bonus movie is a normal never-batched candidate, so the next rotation can pick it. The candidate pool can grow mid-season, and a queue that had run empty can refill.

### What members see during the season

While `RATING_OPEN`:

- The Ranking tab is hidden. `/imdb-lta/ranking` redirects to `/imdb-lta/lote`.
- Revisar nulls `averageScore` and shows rating count as 0 (`hideAggregates` on `rate/page.tsx`). Members should not see a group promedio mid-season.
- Admins still see averages and individual scores on `/imdb-lta/admin` (Películas, Personas, Lotes). That page is not phase-gated.

The original plan's "live/provisional ranking during `RATING_OPEN`" is **historical**.

On `/home`, the open lote with votes missing is the "now" card (see [Home](#home)). Otherwise a small IMDB LTA card (`home/_components/imdb-lta-home.tsx`) comes after ¿Qué veo hoy?: "Ya votaste este lote" with "Ver Revisar" → `/imdb-lta/rate` when the member finished the open lote during `RATING_OPEN`, and in every other state a teaser linking to `/imdb-lta`. Both read `getOpenBatchHomeSummary`, once per request. Only the member's own count: no scores, rating counts or other members' progress.

`/imdb-lta`, where the IMDB LTA links of the nav point, renders the current phase's page without redirecting: the nomination builder in `NOMINATION_OPEN` and `NOMINATION_CLOSED`, the lote in `RATING_OPEN` and the official ranking in `RATING_CLOSED`, with that section's tab marked as current. `/imdb-lta/lote` and `/imdb-lta/ranking` keep working. The Nominaciones tab shows only in the two nomination phases. Admin controls are on `/imdb-lta/admin`.

### Estadísticas

The Estadísticas tab (`/imdb-lta/stats`) is visible in `RATING_OPEN` and `RATING_CLOSED`. It shows personal stats built by `loadImdbLtaDashboard` → `summarizeDashboard` (`src/lib/api/imdb-lta-dashboard.ts`). Revisar stays focused on reviewing and changing scores.

- **Scope:** movies that appeared in a lote, open or closed (`batchState !== 'locked'`). Locked candidates never count. The Progreso card on Revisar keeps its older definition, closed lotes only.
- **Sections:**
  - **Tus lotes:** your scored/total per lote. A re-queued movie counts in each lote it appeared in.
  - **Tu forma de puntuar:** a histogram of your own scores, your average, your most-used score.
  - **Tu ritmo:** how many scores you gave per week over the last 12 weeks.
  - **Lo que salió:** released vs watched counts by década, género and país. Each row also shows "tu promedio" if you have 3 or more scores in it.
- **Never shown:** group averages, group rating counts, rankings, comparisons with the club, or any list of movies ordered by score. A unit test checks that group fields on the input do not change the output.
- **Bucket order:** buckets are sorted by count, or by chronology for décadas, never by score.

### Resumen de temporada

The Resumen tab (`/imdb-lta/resumen`) exists only in `RATING_CLOSED`. Other phases redirect (`RATING_OPEN` to `/imdb-lta/lote`, the rest to `/imdb-lta`), and `loadSeasonRecap` (`src/lib/api/imdb-lta-recap.ts`) returns null outside `RATING_CLOSED`, so the server refuses even if the tab is hidden. Estadísticas is unchanged and stays personal-only; the recap is the one place that compares you with the club.

- **Club section:** podium and top 10 (same ranking as `/imdb-lta/ranking`: released movies with 5 or more ratings), the 3 most watched (most ratings), the 3 most divisive (highest standard deviation of scores among qualified movies), the 3 most pinned in Quiero ver, and season totals (lotes, released movies, ratings, participants) plus the club average. It is cached with tag `imdb-lta-recap`; changing the phase expires the tag.
- **Your section:** movies scored, your average vs the club average, your top 3, up to 3 movies where you scored furthest above and 3 furthest below the club average, your nominations with their final rank (or "sin ranking" under 5 ratings), and agreement with the club.
- **Agreement:** mean absolute difference between your score and the club average, over movies you scored that qualified. Needs 3 or more such movies. Up to 0.8 "Muy alineado", up to 1.3 "Bastante alineado", up to 2 "Con criterio propio", above that "A contramano del club".
- **Privacy:** the personal section only holds your own scores and club averages, never another member's individual score.
- **Compartir:** downloads a PNG of your own card in the browser (`html-to-image`). Text only, no posters.

### Revisar filters

Implemented in `matchesRatingFilter`:

| Tab | Filter | Who is on it |
| --- | --- | --- |
| Por votar | `pending` | Released, eligible, not scored, not skipped. Optional "solo las que no llegan al ranking" keeps movies under 5 ratings. Sort: fewest ratings first. |
| Ya puntuadas | `mine_done` | Scored, and batch is open or released (so a lote vote can be edited). Open-batch scores sort first. |
| No vistas | `not_seen` | Skipped, not pinned, still eligible. Includes the open batch. |
| Quiero ver | `want_to_watch` | Skipped and `pinnedAt` set. Newest pin first. |

"No la vi" on the lote deck creates the skip. "Quiero ver" on the lote deck (button, or the Q key) creates the skip already pinned, so the movie goes straight to Quiero ver, and sends the same Quiero ver Telegram ping as pinning from Revisar. In this tree, Por votar cards do not themselves offer the No la vi button. A later chat added it on the review grid; that control is not in `rate/_components` here (**unverified** as shipped).

### Batches

- Size 10. One `OPEN` batch. An admin rotates it from the UI. There is no batch cron.
- Re-queue into a new batch: still under 5 ratings, at most 3 such movies per batch, at most 3 appearances of the same movie (`IMDB_LTA_BATCH_REQUEUE_CAP`, `IMDB_LTA_BATCH_MAX_APPEARANCES`).
- Do not re-queue when at least 70% of active raters skipped it (`IMDB_LTA_SKIP_REQUEUE_THRESHOLD`). Active raters are users with at least one IMDB LTA rating.
- Once you finish the open lote, its "Ya votaste este lote" card lists **Ya votaron** and **Faltan** (`listBatchParticipation`). A person is done once they have rated or marked "no vista" every movie in the lote. The list covers anyone with an IMDB LTA nomination, rating or skip. Pending people show their own count (e.g. 4/10). Scores are never shown.

### Telegram

The site is the system of record. Telegram only notifies.

- Rotating a batch announces the closed batch and the new one. `announcedAt` is the retry marker so a failed send can be repeated without a second logical announce.
- Pinning Quiero ver posts once per claim key. Other people who already pinned the same film are named.
- Finishing every movie in the open batch (skips do not count as finished) posts once per `(user, batch)`.
- "Charlemos de…" on `/imdb-lta/admin` (once the open lote is announced) picks a random movie of the open lote. The admin can roll another or choose one from the list before sending. Nothing is stored and there is no send-once guard: each click posts one text message to the LTA chat. The server only checks that the movie is in the open lote.
- Opening and closing the nominación extra post once each (`bonus-open:<openedAt>`, `bonus-close:<closedAt>`). If the send fails, the window change stays, and pressing the same admin button again only retries the post.
- Claim keys live in `ImdbLtaNotification`. A unique violation means "already sent".
- The events reminder posts once per event date (`events:<YYYY-MM-DD>`, the Argentina date of the events). A failed send releases the claim, so the next call of the job retries it (see [Calendar](#calendar)).
- The one-hour event reminder posts once per event and start time (`event-reminder:<eventId>:<start time ISO>`), so changing the time allows a new reminder. A failed send releases the claim, so the next call retries it.
- Collaborative lists post to the club group (`TELEGRAM_CHAT_ID`) only while a list is **OPEN**: an announcement with the rules, link, owner and premise when an admin creates it (`list-open:<id>`); one message per movie added while OPEN (no claim key, a movie can only be in a list once); a message on close (`list-close:<id>:<closedAt>`, the time is in the key because a list can be reopened and closed again) and on approve (`list-approve:<id>`). The owner's adds and removes during review are not posted. "Lista completa" (created `PUBLISHED`) is never announced. The announcement is awaited: if it fails the list still exists, the form warns, and an admin can press **Reenviar anuncio** on the open list's page (shown while OPEN and `list-open:<id>` is not claimed). The other posts are fire-and-forget; a failure is logged, the claim is released and the action still succeeds.
- Do not put `localhost` in an inline keyboard URL. Telegram rejects it.
- Do not post on every single score. The club asked for the batch, the Quiero ver ping, and the nominación extra open/close only.

Copy builders: `src/lib/api/imdb-lta-notifications.ts` (LTA) and `src/lib/api/list-notifications.ts` (lists). Claim and release helpers are shared in `src/lib/api/telegram-claims.ts`.

### Trivia

Admin builds a game in `/imdb-lta/admin/trivia`: still frames cropped with `sharp`, revealed step by step. Clues are written by hand in the Telegram group; the app does not build or send them. The closing message reads the year and director from the movie row. It is not generated from admin stats and it is not scheduled. The user rejected both of those.

When starting a draft, the admin can pick a member to host it (**Quién conduce**, default "Solo admins"). The host is stored on the game (`hostUserId`) and is not a role. While that game is `ACTIVE`, the host sees it at `/imdb-lta/trivia` (a Trivia tab appears in their IMDB LTA nav): title, next-crop preview, and the reveal / resolve / no-winner buttons. The host cannot create, reroll, discard or start games, and cannot be picked as the winner. Once the game is `SOLVED` or `ABANDONED` the host loses all of it; nothing has to be revoked by hand. Admins keep full control of a hosted game. The check lives in `canRunTriviaGame` (`src/lib/api/imdb-lta-trivia.ts`) and is applied by the API functions and the frame route.

## Búsqueda y atajos (Ctrl+K)

- Ctrl+K / Cmd+K opens a palette on every signed-in page. In the top bar it is a "Buscar…" pill with a `Ctrl K` / `⌘K` badge from `lg` up, and a magnifier icon below. It searches only `Movie` rows already in the app (MAM, lists, year tops, IMDB LTA, Oscar nominees); it never calls TMDB and never imports.
- Matches title, original title (substring, accent and one-typo tolerant) or an exact IMDb id. Minimum 2 characters, 10 results. It takes up to 200 characters, like the text box, and titles are matched on the first 100.
- Results carry poster, title, year and one tag (`MAM #n` or `En listas`). They never carry IMDB LTA data: no scores, counts, ranks or nomination tags.
- Under the titles, one row can lead to ¿Qué veo hoy?, always showing all services (`disponible=pais`). While the member types, only the [text box](#text-box) parser runs: no model, nothing leaves the app and no search is counted.
  - "Buscar: Suspenso · Corea del Sur" shows when the parser read the whole text for sure: nothing left over, no typo guess, nothing ruled out and no filter lost (a country no movie comes from or a range the wrong way round counts as lost; a region needs only some of its countries). It names the filters as the chips do, and can show along with title matches.
  - "Buscar «…» en ¿Qué veo?" shows when the parser is not sure and no result has the typed text inside its title or original title, ignoring accents and case: look-alikes ("Scorned" for "scorsese") do not hide it. Only choosing it reads the text as the ¿Qué veo hoy? box does (member names removed, same daily limit, and the Cloudflare note when the key is set). The text never goes in the URL. If nothing is understood the palette stays open and says so. It is not offered for one word under 4 letters.
  - An IMDb id has no row, and if the parser's lists cannot be read, or are not ready 150 ms after the titles, there is none. The row is not highlighted by default while a title, shortcut or list matches. The palette never lists the movies of a description.
- With nothing typed the palette lists shortcuts ("Ir a"): Mis picks del MAM (only for a MAM participant), Lote actual de IMDB LTA (only while the phase is `RATING_OPEN`, when there is a batch to rate), Revisar (IMDB LTA), Mi Top del Año, Mi podio, Mis predicciones (Oscalos), then every sidebar section. Typing filters them (accent and case insensitive, from 1 character) and adds "Listas" and "Películas". Lists are every list the `/lists` index shows, whatever its status; `OPEN` ones carry an "Abierta" tag. Admin pages are not listed.
- The palette context (`getPaletteContextAction`) carries list id, name and status, whether the user is a MAM participant, and whether the IMDB LTA phase is `RATING_OPEN`. Phase only: no scores, counts or batch movies.
- Opening a result shows the shared movie sheet. When the sheet is opened on a page whose context is MAM or a list (pages with no context of their own, such as `/home`, `/calendar` and `/oscars`, use the MAM kind) and the movie does not belong to that context, "Abrir página completa" goes to its primary home: MAM (if it has picks), first published list, year tops, IMDB LTA, else `/year-tops/movie/[id]`. `/year-tops` and `/imdb-lta` pages keep their own route, since both accept any movie. A movie whose only home is an IMDB LTA nomination links to `/imdb-lta/movie/[id]`; that reveals pool membership only, never scores or counts. Ctrl/Cmd+Enter goes to that page directly.

## Entrar con huella

A member can add a passkey (fingerprint, face or device PIN) and sign in with it instead of the password or Google. It is a way to sign in, not a lock when the app opens. Only the public key is stored.

- **Never creates an account.** A passkey is added to the signed-in account only, so sign-up keeps its VIP gate.
- **Adding** is in Ajustes, under "Huella o cara", and needs a sign-in from the last 24 hours. An older session is told so and offered "Volver a entrar", which signs out. It requires the fingerprint, face or PIN. It is named after the device (iPhone, iPad, Android, Windows, Mac, else Dispositivo) and listed with the date; there is no renaming.
- **Signing in:** "Entrar con huella" on `/sign-in`, or the offer in the email field's autofill. No email is asked first. It requires the fingerprint, face or PIN. Cancelling the prompt shows nothing. The session lasts 90 days, like Google's. Banned users cannot sign in this way either.
- **Deleting** asks for confirmation and needs no recent sign-in, so a lost phone's passkey can be removed at once. It does not close sessions already open. A password reset does not remove passkeys.
- Previews have no passkeys. Members learn about them only in Ajustes: there is no notice or suggestion.

## Perfil de miembro

`/miembro/[slug]` gathers what a member did across the club. Only users with an account have one (MAM and year-top participants without an account keep their own pages). Any signed-in member can open any profile; banned users have none (404).

- **Mi podio** (first, under the name, full width): the member's favourite movies of all time. "Podio" holds up to 3, ranked; "Casi entran" up to 5 runners-up, ordered too. Posters link to the movie's MAM page when it has MAM picks, otherwise to its Top del Año page.
  - Any signed-in member sees any member's favourites, at any time: no seasons and no publish step. A podium with one or two movies shows as it is. Only the owner changes them, at `/mi-podio`, and changes save as they are made.
  - A movie is in one of the two lists, never both. A movie put into a full podium sends the last one to the top of "Casi entran". A full "Casi entran" refuses a movie coming down from the podium, and with both lists full a new movie is refused.
  - A podium movie can carry a note: plain text, optional, 140 characters at most. A movie that moves to "Casi entran" keeps its note, which other members do not get while it is there; it shows again if the movie returns. Removing the movie deletes the note.
  - Favourites do not mark a movie "La vi" and give no MAM or Top del Año points.
  - Empty: your own profile invites you to build it; others see nothing.
- **Vos y {name}** (another member's profile only, below Mi podio, full width): "Coinciden en", the movies you both picked, and "De sus elegidas, te faltan", up to 6 of their picks you have not seen. Posters with where the pick comes from (`MAM`, `Top del Año {year}`); never a number, percentage or ranking about the match. A row is hidden when empty, and the section when both are.
  - **Picks:** MAM picks that are not special mentions, plus Top 10 and Mejores vistas of published years. Peores and unpublished years never count, for either member. A match counts across sources and years; its label is the sources you share, or theirs when you share none. No limit on matches: MAM first, then newest year, then title.
  - **Te faltan:** also leaves out movies you marked "La vi", rated in IMDB LTA, or picked anywhere (Peores, special mentions, your own list for an open year and your favourites, in either list, included). Borrador notes and IMDB LTA nominations do not remove a movie: neither means you have seen it. Order: MAM top picks, yearly number ones (newest first), other MAM picks by MAM rank, other yearly picks (newest year, position, title). Shown to viewers with no picks too.
  - Only your own seen marks and ratings are read, never the other member's. MAM picks change through scripts only, so they follow the cache life; seen marks, ratings and publishing a year refresh at once. This is a separate section: Vistas is unchanged, counts only with no comparisons.
- **Sections** (below those; each hidden when empty, in this order): Vistas (counts only: "Vio {n} de las {total} del top MAM" and "{n} en todo MAM", "Viste…" on your own profile; hidden when the member has seen nothing; never movie lists or comparisons), MAM (counts and up to 12 picks with review excerpts, "Ver todas" to the participant page), Top del Año (published years only, as everywhere else; by year: Top 10, Mejores vistas, Peores 3, in stored rank order, with #1 marked), Listas ("Sus listas" with Abierta / En revisión badges; "Aportó a" with movie counts, excluding owned and ownerless lists), Oscalos, Trivia, IMDB LTA nominations.
- **Oscalos:** one row per edition voted in. Closed editions (ceremony passed or no longer active) show "{year} · {score}/{categories with a winner} · puesto {rank}" (ties share a rank, same rule as the leaderboard) and a Ganador badge for a win; each closed row links to that member's ballot in the archive (`/oscars/archivo/<year>?miembro=<userId>`). The closed rule is `isEditionClosed` in `src/lib/api/oscars-archive.ts` (an inactive edition with a future ceremony date stays open). Open editions show only "Votó": no score, no picks.
- **IMDB LTA:** only trivia wins and, once the phase is `RATING_CLOSED`, the movies the member nominated (posters, no counts). Never scores, rating counts, averages or rankings, not even the member's own; before `RATING_CLOSED` the section is absent.
- **Slugs:** `User.slug` is unique, set once and never changed by a rename. The migration backfills it (linked MAM slug, then linked year-top slug, then the name; collisions get -2, -3 by creation date). New users get one in the Better Auth `user.create.after` hook, which only logs on failure. `/miembro/<user id>` redirects to the slug, and renders when there is none.
- **Directorio (`/miembros`):** every signed-in member can browse it. It lists every user with an account who is not banned, sorted by name ignoring case and accents, each as an avatar (initials when none) and a name linking to the profile, plus a name filter. Nothing else: no stats, counts, scores, emails or roles. Linked from the account menu (Mi perfil, Miembros, Ajustes), and the profile breadcrumb leads back to it.
