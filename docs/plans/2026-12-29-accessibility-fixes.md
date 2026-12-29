# Accessibility fixes from Lighthouse

Issue: #208

## Goal

Everyone can reach, read and tap the controls Lighthouse flagged on `/mam`, `/que-veo`, `/calendar` and the movie page. Lighthouse accessibility is 100 on those four pages (mobile, signed in).

## Answers and assumptions

- The movie page control is not a dialog trigger. It is `InfoPopover`: a popover on touch and a tooltip on hover devices. A Radix tooltip opens on focus and **closes** on click, so a plain `<button>` would close with Enter and Space. `InfoPopover` has to keep it open for keyboard clicks.
- Look stays the same, except slightly darker avatar inks and slightly lighter secondary text.
- Names: "Mes" and "Año" for the dropdowns, as in the issue. The account button becomes "Cuenta de {nombre}", which contains the visible initials (the first two letters of the name).
- `text-zinc-500` measures 6.45:1 on zinc-950 and 5.31:1 on zinc-900, the backgrounds this text sits on. It would fail on zinc-800 (4.43:1), where only icons use zinc-600.

## Rules touched

- DECISIONS "Film stock look": muted print inks for initials, condensed face on `h1` to `h3`.
- React Compiler: no `useMemo`, `useCallback` or `React.memo`.

## Changes

1. **Popover trigger.**
   - `src/components/ui/info-popover.tsx`: on hover devices, control the tooltip's `open` state. When a click comes from the keyboard (`event.detail === 0`), call `preventDefault()` so Radix does not close it, and set it open. Escape, blur, hover and mouse clicks behave as today.
   - `src/components/movie/movie-sidebar.tsx`: the trigger `<div>` becomes `<button type="button">` with `w-full text-left`, only `<span>` inside, and `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`.
2. **Calendar.** `src/components/month-year-picker.tsx`: `aria-label="Mes"` and `aria-label="Año"` on the two `SelectTrigger`s.
3. **Avatar inks.** `src/components/participant-avatar.tsx`: `#5d7a45` to `#547040` (4.61), `#8a6a44` to `#7f613e` (4.72), `#9a5a6a` to `#925464` (4.73).
4. **Secondary text**, `text-zinc-600` to `text-zinc-500` on text only:
   - `nomination-builder.tsx` (the two IMDb ID lines), `create-list-form.tsx` (two "(opcional)"), `streaming-providers-field.tsx` (help text), `profile-form.tsx` (role label, country help, email help).
   - Left alone: icons, borders, bars, and the calendar's disabled days (disabled controls are exempt).
   - `home-sections.tsx:45` belongs to the home session (#207): hand it over through the shared notes.
5. **MAM and Top del Año cards** (`src/components/mam-movie-card.tsx`, `src/components/year-top-movie-card.tsx`, same markup):
   - Title link: `-my-[3px] py-[3px]`, so a one-line title is about 25 px tall without moving anything.
   - Title `h3` to `h2`.
   - Participants button: drop the `aria-label` and start its content with `<span className="sr-only">Ver participantes ({n}): </span>`, so the name contains the visible initials. Add a `focus-visible` outline; today it has none.
6. **Heading order**, `h3` to `h2`: `src/components/list-card.tsx`, and the empty states in `mam-movie-grid.tsx`, `list-movie-grid.tsx`, `year-top-movie-grid.tsx` and `special-mentions-grid.tsx`. All sit directly under the page's `h1`.
7. **Movie page headings.** With no MAM votes there is no "Críticas" `h2`, so the page jumps from `h1` to `h3`. In `movie-sidebar.tsx` and `watch-providers-section.tsx`, `h3` to `h2` and `h4` to `h3`. The former `h4`s get `font-sans`, because `h3` would switch them to the condensed face. "Menciones especiales" in `movie-reviews-section.tsx` becomes `h2`.
8. **¿Qué veo? cards.** `que-veo-card.tsx`: drop the `aria-label` and give the poster `alt=""`, so the button is named by its title and year.
9. **Account button.** `src/components/shared/nav-user.tsx`: only the `aria-label` line. #205 also edits this file.
10. **Last:** `src/app/(authed)/que-veo/page.tsx`, only the JustWatch line. #206 also edits this file; rebase first if it has merged.
11. **Found while testing.** `src/components/movie/seen-progress.tsx`: the "vistas" bar has no name, which costs `/mam` 4 points for members with films marked as seen. Add `aria-label="Películas vistas"`.

## Tests

- New `src/components/ui/info-popover.test.tsx`: on a hover device, Enter and Space open the content after Escape closed it, and a mouse click does not submit or change anything.
- `src/components/mam-movie-card.test.tsx`: the participants button's name contains the visible initials and the count.

## Browser test

Local database, member account, port other than 3000. No writes.

- Movie page: Tab to a "Historial de Tops" row, see the ring, Escape, then Enter and Space. Same at phone width with touch.
- `/mam`: cards look the same, participants popover, title link. `/calendar`: change month and year. `/que-veo`: open a card. Account menu opens. `/lists` and `/year-tops` cards.
- Lighthouse accessibility, mobile, on `/mam`, `/que-veo`, `/calendar` and `/mam/movie/40`, before and after.

## Docs

None: no documented rule changes.

## CI time

Two or three small jsdom tests, about a second in one unit shard.

## Out of scope

- `src/app/(authed)/home/` and the lists carousel (#207).
- The empty-state `h3`s in `mam/my-list/page.tsx` and `mam/participant/[slug]/page.tsx`, which #206 is rewriting.
- Replacing `InfoPopover`'s tooltip with a popover on desktop.
