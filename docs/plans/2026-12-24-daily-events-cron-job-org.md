# Daily events cron on cron-job.org

**Status:** approved 2026-12-24. **Size: Large** (cron route that writes data).

## Goal

The club gets one reliable Telegram message the evening before an event, with the right day and time. Both scheduled jobs run from cron-job.org, and Vercel runs none.

Today Vercel's free plan fires the job about 40 minutes late (03:30 UTC instead of 02:50, seen in every Sentry check-in from 2026-12-17 to 2026-12-24). That is after midnight in Argentina, so "tomorrow" is a day later than intended, and Sentry records a missed run every day.

## Decisions

- **Scheduler (user):** cron-job.org for everything. `watch-providers` is already there; `daily-events` moves.
- **Time (user):** 22:00 `America/Argentina/Buenos_Aires`, with a second call at 22:20. The second call is the retry: it does nothing if the message already went out. It also picks up events added after a first call that found none.
- **Send once (assumption):** one message per event date. An event added after that date's message was sent is not announced.
- **No events tomorrow:** no message, as today.
- The route path, `CRON_SECRET` check and Sentry monitor slug (`daily-events`) stay the same.

## Rules touched

- DECISIONS "Daily recommendation is keyed by the Argentina date and create-only": unchanged. The job still ensures today and tomorrow, so the new hour is safe.
- BUSINESS_LOGIC "Telegram": claim keys live in `ImdbLtaNotification`; a failed send releases its claim.
- CONVENTIONS: a catch around a Telegram send uses `logBackgroundTelegramError`, not a second `console.error`.

## Changes

No schema change.

1. **Send once.** `src/lib/api/telegram-claims.ts`: `sendClaimed` returns whether it sent (`true`) or the key was already claimed (`false`). Existing callers ignore the result.
2. **Date.** `src/lib/api/telegram-events.ts` and the route: replace both hand-written "tomorrow in UTC-3" blocks with `getArgentinaDateKey(now, 1)`. The route computes the date once and passes it to the query, the title and the claim key.
3. **Message.** `src/lib/utils/telegram.ts`, `formatEventMessage`: format times in `America/Argentina/Buenos_Aires`, and pass titles and descriptions through `escapeHtml`.
4. **Route.** `src/app/api/cron/daily-events/route.ts`:
   - send through `sendClaimed` with key `events:<YYYY-MM-DD>` (the event date) to `TELEGRAM_CHAT_ID`;
   - report `alreadySent` in the JSON result; an already-sent call is a success;
   - Sentry monitor: schedule `0,20 22 * * *`, timezone `America/Argentina/Buenos_Aires`;
   - update the comments that mention Vercel cron and `vercel.json`.
5. **Remove the Vercel cron.** `vercel.json`: delete `crons`, keep `buildCommand`.

## Tests

- `formatEventMessage`: 00:00 UTC shows as 21:00; `<`, `>` and `&` in a title or description are escaped.
- Route: a second call for the same date sends nothing and returns 200; a failed send returns 500 and releases the claim, so the next call sends; the claim key uses the Argentina date, including across New Year; monitor schedule and timezone.
- `getTomorrowEvents`: existing cases, adapted to the date argument.
- `sendClaimed`: returns `true` when sent and `false` when already claimed.

## Docs

- ARCHITECTURE: "Jobs and long requests" (both jobs on cron-job.org, times, header) and the Sentry cron paragraph.
- BUSINESS_LOGIC: calendar rule (evening before, Argentina time, once per date) and the new claim key.
- DECISIONS: new entry "Scheduled jobs run on cron-job.org". Why: Vercel's free plan ran the job after midnight. Rejected: Vercel cron, and Vercel Schedules (beta, 15-minute window on this plan).

## Cutover (user, on cron-job.org)

1. Merge, and wait for the production deployment.
2. Create the job: `GET <production URL>/api/cron/daily-events`, timezone `America/Argentina/Buenos_Aires`, every day at 22:00 and 22:20, header `Authorization: Bearer <CRON_SECRET>` (same as the `watch-providers` job), failure notifications on.
3. Use its test run, or wait for 22:00, and check the response is 200 and Sentry shows an OK check-in. A test run posts the real message if there are events tomorrow.

Do not enable the job before the deployment: the old code has no send-once guard. Merging early in the day leaves time to create it before 22:00.

## Out of scope

- Changing the `watch-providers` job.
- Yearly events on 29 February, which are only announced in leap years.
- Announcing events on the same day, or per-member reminders.
