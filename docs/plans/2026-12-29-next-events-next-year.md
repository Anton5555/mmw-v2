# Próximos eventos: yearly events that fall next year

## Goal

"Próximos eventos", on `/home` and `/calendar`, must show the five events that really come next. Today it drops yearly events whose next date is in the next calendar year, applies the limit before sorting by real date, and uses the server's UTC date. Fixes #204.

## Answers and assumptions

- The approach comes from the issue: the Argentina date is an argument, one helper computes the next occurrence, sort by it, then take 5.
- A yearly event on 29 February shows on **28 February** in non-leap years (it stays in its month). Today the panel shows it on 1 March, by accident of `new Date`. The month grid and the Telegram message still match the exact day, so they skip it in those years; both are out of scope.
- The same clamp covers any day the month does not have (the form accepts day 31 for every month).
- Events on the same day keep today's order: by `time`, those without one last.
- The panel works out "Hoy", "Mañana" and "En N días" from the date the server passed, not the browser's clock, so it always agrees with the list it got.

## Rules touched

- BUSINESS_LOGIC "Calendar": `year` null repeats every year. The panel's rule is not written down yet.
- `'use cache'` functions take the date as an argument, as `getDailyRecommendation` does.

## Changes

1. `src/lib/utils/event-time.ts`: add `getNextOccurrenceKey({ day, month, year }, todayKey)`, which returns a `YYYY-MM-DD` key. With a year: that date. Without: this year's date if it is `todayKey` or later, else next year's. The day is clamped to the month's last day in the year being computed. Pure string and UTC maths; no local time zone.
2. `src/lib/api/events.ts`: `getNextEvents(todayKey: string)`. Query: every `year: null` event, plus dated events from `todayKey` on (`year` greater, or same year and a later month, or same month and `day` on or after). Order by `time` in the query, no `take`. In code: stable sort by next occurrence, `slice(0, 5)`, then `withDiscordUrl`. Keep `'use cache'` and `cacheTag('events')`. No `new Date()` inside.
3. `src/app/(authed)/calendar/_components/next-events.tsx`: new required prop `todayKey: string`. Use the helper for the date; drop `new Date()`, its `oxlint-disable` comment and the inline roll-over. Days away is the difference between the two keys; format the date from the key without shifting it by time zone (date-fns `parseISO` of a date-only key is local midnight).
4. `src/app/(authed)/calendar/page.tsx` and `src/app/(authed)/home/_components/home-sections.tsx`: compute `getArgentinaDateKey(new Date())` once per render (after `searchParams` / `connection()`), pass it to `getNextEvents` and `NextEvents` (three places).

## Tests

Tests first. Fixed dates, no real member names (the repo is public).

- `src/lib/api/events-and-telegram-events.test.ts`, `getNextEvents` block only, rewritten as behaviour tests (the mock returns rows, assert the ids returned):
  - on 2026-12-29 a yearly March event is returned;
  - an event this week comes first and survives five or more next-year events, dated and yearly mixed; at most 5 are returned;
  - a yearly event today comes first, and one from yesterday goes to next year;
  - at 22:00 Argentina time (`2026-12-30T01:00:00Z` through `getArgentinaDateKey`), today's event is still first;
  - same-day events keep the query's order; the `events` cache tag is set.
- `src/lib/utils/event-time.test.ts` (new): the helper: 29 February in 2027 (28 February), in 2028 (29 February), rolling over from 1 March 2027 to 2028-02-29, and on 28 February 2027 itself; today; yesterday; a dated event.
- `src/lib/api/events.integration.test.ts`: one case for the query on 2026-12-29: past dated events are left out; today's, later and yearly ones are returned in order.
- `src/app/(authed)/calendar/_components/next-events.test.tsx` (new, jsdom, dialogs and session mocked): with `todayKey` 2026-12-29, a yearly 5 March event shows "mar" and "05" and "En 66 días" is absent (over 60 days), a yearly 29 December event shows "Hoy", a yearly 2 January event shows "En 4 días".

Do not change the `getMonthEvents` or `getTomorrowEvents` tests.

## Browser test

Built-in browser, local database, read only: `/home` and `/calendar` show upcoming events with next year's dates, at desktop and phone width, with no console errors. No event is saved, edited or deleted.

## Docs

`docs/BUSINESS_LOGIC.md`, Calendar: one paragraph with the panel's rule, including 29 February.

## CI time

About a dozen in-memory cases, one small jsdom file and one integration case: a second or two at most, split over the existing machines.

## Out of scope

`getMonthEvents`, the month grid, the Telegram event functions, the event form's day validation.
