# Event form: keep the date and time right when the type changes

## Goal

In the calendar's create and edit forms, what is saved always matches what the picker shows. Switching to a date-only type (birthday, anniversary) clears year and time; switching back restores the last picked date and time.

## Answers and assumptions

- An edited event whose picker was not touched gets its **stored** year and time back on a round trip, not values rebuilt from the picker. Events saved from abroad with a mismatched day are deliberately not repaired (DECISIONS "Times in the member's zone").
- A stored birthday or anniversary changed to another type, picker untouched, takes the date the picker shows, with its year and 00:00 (no time chosen).
- A day picked while the type is date-only counts as the last picked date, with the hour the picker still holds.
- Rows already saved with a leftover year or time are not repaired.

- The month bug in the picker is fixed here too (user's answer); the picker is used only by these two forms.
- Browser test in the built-in browser (user's answer).

## Rules touched

- BUSINESS_LOGIC "Calendar": date-only types have no time; 00:00 Argentina time means no time chosen; the form takes Argentina time.
- BUSINESS_LOGIC "Discord events": a future time is required, and changing the type deletes the Discord event. Neither changes.
- CLAUDE.md: no `useMemo`/`useCallback`; actions keep `serverAction` and `requireUser`.

## Changes

1. `create-event-dialog.tsx`: the effect that applies `selectedDate` runs only when the sheet opens or `selectedDate` changes, never on a type change. A ref holds the last picked date (starts as `selectedDate`, reset on each open). The type select's handler sets the type, then clears year and time for a date-only type, or writes month, day, year and time from the last picked date.
2. `edit-event-dialog.tsx`: same handler. With nothing picked, switching back restores the stored month, day, year and time; if the stored event is date-only, it uses the date the picker shows. The ref is reset when the sheet opens or the event changes.
3. Restoring the time validates after a submit, as picking does, so the Discord time error does not go stale.
4. `src/lib/actions/events/update-event.ts`: write `year: data.year ?? null` and `time: data.time ?? null`. Prisma ignores `undefined`, so today a dated event turned into a birthday keeps its old year in the database and shows in that year only.

5. `src/components/datetime-picker.tsx`: moving to another month (arrows or the month and year selects) only moves the calendar; it no longer calls `onChange`. Today it sets the form to the 1st of that month while the button still shows the old date. Changing the hour after moving the month must keep the picked day, not jump to the month being viewed: the time inputs work on the picked date, and a day picked later keeps the chosen hour. With nothing picked yet, the hour applies to the day the popup starts on, as now.

Share code between the dialogs only if it comes out simpler than two short handlers.

## Tests

Tests first, each seen failing before the code:

- Create: pick 21:00, birthday, back to another type, save: 21:00 on the picked day is saved.
- Create: pick 21:00, birthday, save: no year or time.
- Edit: stored event with a time, birthday, picker untouched, save: the action is called with no year or time.
- Edit: the same, then back to the first type, save: the stored year and time.
- Edit: pick another date, birthday, back, save: the picked date and time.
- Edit: stored birthday changed to another type, picker untouched, save: the date the picker shows, at 00:00 Argentina time.
- `datetime-picker.test.tsx` (new, real picker): moving to another month does not call `onChange` and the button keeps its date; then changing the hour keeps the picked day; then picking a day keeps the hour.
- `event-mutations.test.ts`: updating to a birthday writes `year: null` and `time: null`.

The rest guard against regressions: `event-form-time.test.tsx`, `discord-time-error.test.tsx`.

## Browser test

Create and edit forms: change the type in both directions and compare the picker with the hint line. Stop before saving: saving an event needs the user's yes, because events can sync to Discord.

## Docs

`docs/BUSINESS_LOGIC.md`, Calendar: one sentence on what changing the type does to the year and time.

## CI time

A few component tests in an existing jsdom file and one unit test: under a second.

## Out of scope

- Repairing rows already saved with a leftover year or time.
- 29 February birthdays, which the edit picker shows as 1 March in non-leap years.
