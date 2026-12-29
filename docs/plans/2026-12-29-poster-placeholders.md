# Poster loading placeholders

Closes issue #209 (last open item; the other five shipped in PR 221).

## Goal

While a poster loads, its card shows a tinted box with a film icon instead of an empty dark one. A poster that is missing or fails to load ends in that same box.

## Answers and assumptions

- CSS only: a background on the poster box, behind the image. The image paints over it, so there is nothing to remove when the poster arrives, whether it came from the cache or before hydration. No fade, no `onLoad`, no state.
- The placeholder does not move. A shimmer needs script to stop it when a poster fails, and it would keep running behind every loaded poster.
- The icon is quieter than today's "no poster" icon (`zinc-600` instead of `muted-foreground`), because a full grid shows it at once.
- Reduced motion and layout shift need nothing: no animation, and the box size does not change.

## Rules touched

- DECISIONS "Film stock look": semantic tokens and palette colours.
- DECISIONS "The poster transition defers the URL value, and the sheet fades".
- CONVENTIONS: posters use `posterSrc` and `AppImage`. CLAUDE.md: no `useMemo`/`useCallback`.

## Changes

1. `src/app/globals.css`: `@utility poster-box`. It sets the muted background and a centred 48 px film icon (inline SVG data URI) on the box, unless the box has `data-poster-flight`. The same background goes on `> img::before`: browsers draw that pseudo-element only for a broken image, where it covers the broken-image icon and the alt text.
2. `src/components/mam-movie-card.tsx`: `poster-box` on the poster box, in place of `bg-background` and the `Film` fallback. `data-poster-flight` is set while `posterRole !== 'idle'`: during the transition the poster is captured apart from the page, so without this the icon would show in the card while the poster travels.
3. `src/app/(authed)/que-veo/_components/que-veo-card.tsx`, `src/components/year-top-movie-card.tsx`: the same box, and no `Film` fallback.
4. `src/components/ui/focus-cards.tsx` (list grid): the same box. A list movie with no poster gets the icon; today it is an empty box. A poster that fails shows the title too, because these cards have no caption (added after review).
5. Remove the imports this leaves unused.

## Tests

`src/components/mam-movie-card.test.tsx`: the poster box is marked as in flight only for the card whose poster is in the sheet, and a movie with no poster renders the box with no image.

## Browser test

Production build on a free port, phone and desktop width, throttled network:

- `/mam`, `/que-veo`, a list and a Top del Año list: icon while loading, poster on top once loaded.
- Cached reload: no icon left on top, no fade.
- Blocked poster and movie with no poster: the box with the icon, no broken-image icon.
- MAM card to sheet and back, normal and with reduced motion: no icon in the card during the flight.
- Largest paint, layout shift and script size on `/mam`, before and after.

## Docs

- `docs/CONVENTIONS.md`: a poster card's box uses `poster-box`.
- `docs/DECISIONS.md`: why the placeholder is CSS and static, and what was rejected.

## Out of scope

Small thumbnails, the home cards, the Top del Año landing covers, the movie sheet and the IMDB LTA screens.
