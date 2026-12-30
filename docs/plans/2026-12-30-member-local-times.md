# Event and ceremony times in each member's zone

**Goal.** Members in Madrid and London see when an event or the Oscalos ceremony happens in their own time, without converting. Members in Argentina see no change.

**What happens today** (read in the code, not reproduced)

- `/calendar` and "Próximos eventos" format the time with no zone: the server renders UTC and the browser its own time, with a possible hydration error and no label.
- The event form reads and saves in the browser's zone. From Madrid, picking 15 March with no time saves 20:00 on the 14th in Argentina with day 15, so it counts as a chosen time; picking 04:00 saves 00:00 Argentina, which means "no time chosen". Reopening an event whose local day differs shows the wrong day.

**Answers and assumptions**

- The user approved: the form takes Argentina time, with the member's own time shown below it; an event stays on its Argentina day and the time names the member's day when it differs; the home card shows the member's time too; 00:00 is hidden in the calendar; `pnpm test:e2e` is the browser test.
- The server renders Argentina time and the browser swaps it after hydration, only when the member's date or clock differs. A zone with the same clock as Argentina sees no change.
- An event stays on its Argentina day in the grid, the lists, "Hoy" and "Mañana". When the member's day differs, the time says so: "01:00 hs del 15 mar (tu hora)"; otherwise "20:00 hs (tu hora)".
- For an event that repeats every year, the time is converted on its next date, so European summer time is right.
- Events already saved from abroad with a mismatched day are not repaired.

**Rules touched.** BUSINESS_LOGIC "Calendar" and "Oscalos"; 00:00 Argentina means no time chosen; the server's Discord time rule and the ballot cutoff do not change.

**Changes**

1. `src/lib/utils/argentina-time.ts`: `argentinaLocalToUtc` and `utcToArgentinaLocal` move here from `src/lib/oscars/edition-import.ts`, plus helpers to turn picker fields into the saved instant and back. No server action changes.
2. A shared client component that takes an instant and renders Argentina time, then the member's own after hydration (`useSyncExternalStore`, with the server snapshot as Argentina). One for both features, with a text variant for each.
3. Oscalos: the ceremony line in `src/app/(authed)/oscars/results/page.tsx` and the blocked banner in `src/components/oscars/oscar-ballot-form.tsx`: "15 de marzo de 2027 a las 01:00 (tu hora)". The server's error message and the ballot dates stay in Argentina time.
4. Calendar: `next-events.tsx`, `events-calendar.tsx`, and the event card in `home-now.tsx`. A 00:00 Argentina time shows nothing, as the home card already does.
5. Form: `create-event-dialog.tsx` and `edit-event-dialog.tsx` read and write Argentina time, labelled "Hora de Argentina". For a member abroad, a line under the picker shows the same moment in their time.
6. Docs: `docs/BUSINESS_LOGIC.md`, `docs/DECISIONS.md`, `docs/CONVENTIONS.md`.

**Tests**, first:

- Unit, with the process in Argentina, Madrid and UTC: the swapped text, midnight crossing, summer time, 00:00 hidden, picker fields to instant and back unchanged.
- Component: the form saves the Argentina day and instant from Madrid, and an untouched edit saves what was stored.
- `tests/e2e`: the calendar, the home page and the Oscalos results with a Madrid browser, with no hydration error. The seed gets a future ceremony or event only where no other test reads it.

**Browser test.** `pnpm test:e2e`. No event is saved by hand, so nothing reaches Discord.

**CI time.** Two or three small unit test files.

**Known limit.** The picker works with browser dates, so an Argentina time that falls in the hour Europe skips in March cannot be picked from there.

**Out of scope.** Telegram messages, IMDB LTA, Top del Año and the grid's days.
