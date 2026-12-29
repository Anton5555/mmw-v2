# Home opens with what a member can do now

**Goal:** `/home` opens with the one thing a member can do now, instead of a carousel of every published list in random order. The published lists become a normal row of cards, newest first, with "Ver todas". Builds issue #207 in full.

## Answers and assumptions

Answered by the user on 29 December 2026:

- The top is a compact card with the item's own artwork, not a big image.
- One card, "Redescubrí una lista", shows an older list. It is the same one all day.
- Phone and desktop have the same sections in the same order. Only the layout changes.
- The full change ships now, not the smaller first step.
- Every kind of event can take the top, birthdays and anniversaries included. Today goes before tomorrow, and on the same day events you can join go before birthdays and anniversaries.
- An open list counts only until the member adds a first movie to it.
- When the lote is not the "now" item, IMDB LTA is a slim card after ¿Qué veo hoy? and before the lists.

Assumptions:

- With nothing pending, the "now" card is not drawn: "Recomendación del día" and "Próximos eventos" move up and lead the page. The recommendation never shows twice.
- An event of today stays at the top all day, also after its time has passed, as in Próximos eventos.
- The card shows an event's time as Argentina time and says so. An event at 00:00 has no chosen time and shows none.
- With several open lists the member has not filled, the newest one shows.
- The lists section shows the 5 newest lists plus the older one: 6 cards. With 5 published lists or fewer there is no older card.
- The email-verified toast keeps its text.

## Rules touched

- Only the member's own IMDB LTA progress: no scores, counts or other members' progress.
- Only `PUBLISHED` lists in the lists row.
- "Today" and "tomorrow" are Argentina dates (`getArgentinaDateKey`, `getNextOccurrenceKey`).
- TMDB images use `AppImage` and `posterSrc`. No `useMemo`, `useCallback` or `React.memo`.

## Changes

1. **Choice** (`src/lib/home/now.ts`, pure): `pickHomeNow({ lote, events, openList, todayKey })` returns the lote, an event, an open list or `null`, in that order. `pickHomeLists(lists, todayKey)` gives the 5 newest and steps one list per day through the older ones.
2. **Data** (`src/lib/api/lists.ts`): `getOpenListToFill(userId)`: the newest `OPEN` list with no `MovieList` row added by the member. `getLists` orders equal dates by id, so the order is stable.
3. **Now card** (`home/_components/home-now.tsx`): the lote card (posters, "Votaste X de N", "Votar el lote"), the event card (date tile, "Hoy" or "Mañana", time, "Abrir en Discord" or "Ver calendario") and the open-list card (image, name, "Agregar películas").
4. **IMDB LTA** (`home/_components/imdb-lta-home.tsx`): becomes the slim card, "Ya votaste este lote" or the teaser. Its data call is shared with the now card and runs once per request.
5. **Lists row** (`home/_components/home-lists.tsx`): existing `ListCard`s. A swipeable row on phones, 2 columns on tablets, 3 on desktop.
6. **Page** (`home/page.tsx`, `home-sections.tsx`): the choice is made before any section is drawn, so no section moves afterwards. Order: now, recommendation and events, ¿Qué veo hoy?, IMDB LTA slim card, lists. Every section has a skeleton of its own size, ¿Qué veo hoy? included.
7. **Spotlight** (`src/components/daily-spotlight.tsx`): an optional prop loads its image at once when it leads the page.
8. **Toast** (`home/_components/verified-toast.tsx`): moved out of the carousel.
9. **Removed:** `lists-carousel.tsx` and its test, `ui/carousel.tsx` and the `embla-carousel-react` dependency, which nothing else uses.

Not edited, because other sessions own them: `next-events.tsx`, `globals.css`, the layouts, the film slate files, `page-skeletons.tsx`, `participant-avatar.tsx`, the MAM cards and the other pages.

## Tests

Tests first, one per rule:

- lote with votes missing beats an event of today and an open list; a finished lote does not;
- an event of today or tomorrow beats an open list; one in two days does not count; a yearly event on 1 January counts on 31 December; today beats tomorrow; a joinable event beats a birthday of the same day;
- an open list is chosen when there is no lote or event; nothing pending gives `null`;
- the older list is never one of the newest, stays the same all day and changes the next day;
- integration: `getOpenListToFill` skips lists the member added to, and closed and published lists, and still returns a list only others added to.

Also: the now card renders each case with only the member's own progress, and the toast shows only for `?verified=true`.

## Browser test

`/home` at phone and desktop width as a member with nothing pending, the lists row and "Ver todas", the older list after a reload, the toast, and the console. The local copy has no open lote, open list or event today, so those three cards are checked with sample data in a temporary page that is not committed. No local data changes. Mobile Lighthouse runs against the old and new builds back to back.

## Docs

- `docs/BUSINESS_LOGIC.md`: the home order, the rule for each "now" case, the IMDB LTA paragraph and the "home carousel" mention.
- `docs/DECISIONS.md`: why home leads with what is current, and what was rejected.
- `docs/ARCHITECTURE.md`: the Home row.

## CI time

A few unit tests and one integration case replace the carousel test, and one dependency goes away. No new job or step.

## Out of scope

Notifications, dismissing the card, and any change to the calendar, the lists page or IMDB LTA itself.
