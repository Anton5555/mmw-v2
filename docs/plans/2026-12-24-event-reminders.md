# Event reminders, 1 hour before

**Status:** approved 2026-12-24, built 2026-12-24. **Size: Large** (new cron route that writes data).

## Goal

An hour before a Discord, in-person or other timed event, the club's Telegram group gets a reminder.

## Decisions

- **Lead time (user):** 1 hour before.
- **Frequency (assumption):** cron-job.org calls the route every 5 minutes, so a reminder arrives 55 to 60 minutes before the event. That is about 8,600 calls a month, 0.9% of Vercel's free allowance.
- **Which events (assumption):** `DISCORD`, `IN_PERSON` and `OTHER` with a time and a year. Birthdays and anniversaries have no time.
- **00:00 means "no time chosen" (assumption).** Picking a day in the calendar fills the time with 00:00, so an event left like that would remind people at 23:00 the night before. Events at exactly 00:00 Argentina time get no reminder. The 22:00 message still lists them.
- **Late or missed calls:** the reminder still goes out on the next call while the event has not started. An event created less than an hour ahead gets its reminder on the next call.
- **Send once:** one reminder per event and start time. Changing the time allows a new reminder for the new time.
- **Copy (assumption):** one message per event. It gives the clock time, so it stays true if the call is late:

  ```
  ⏰ Hoy a las 21:00
  💬 Noche de Discord
  <descripción>
  ```

  For an event after midnight (say 00:30), the first line is `⏰ A las 00:30`.

## Rules touched

- BUSINESS_LOGIC "Telegram": claim keys in `ImdbLtaNotification`; a failed send releases its claim.
- DECISIONS "Scheduled jobs run on cron-job.org".
- The route authenticates with `validateCronAuth`.

## Changes

No schema change.

1. **Query.** `src/lib/api/telegram-events.ts`: `getEventsToRemind(now)` returns timed events with `now < time <= now + 60 min`, a year set, one of the three types, and not at 00:00 Argentina time.
2. **Message.** `src/lib/utils/telegram.ts`: `formatEventReminder(event, now)`, sharing the icon, Argentina time and escaping with `formatEventMessage`.
3. **Route.** `src/app/api/cron/event-reminders/route.ts`: `validateCronAuth`, then one `sendClaimed` per event with key `event-reminder:<eventId>:<time ISO>`. One failed send does not stop the others; any failure returns 500 so cron-job.org reports it, and the next call retries.
4. **Timeout.** `src/lib/utils/telegram.ts`: `sendTelegramMessage` passes a 10 s timeout to `callTelegram`, so a hung text message fails, releases its claim and is retried. Trade-off: if Telegram posted but answered late, the retry posts twice. This affects every text message. Albums (`sendMediaGroup`) have no timeout, because Telegram fetches the posters first and a late answer may mean the album was posted. Both cron event routes export `maxDuration = 60`, so the function outlives hung sends and a claim is released.
5. **Monitoring.** No Sentry cron monitor: it would add about 8,600 check-ins a month. Send failures already reach Sentry, and cron-job.org's failure notifications cover a job that stops responding.

## Tests

- Window: 60 minutes ahead is included, 61 is not, already started is not; 00:00 events, birthdays, anniversaries and events without a year are left out.
- Route: 401 without the secret; a second call sends nothing; a changed time sends again; one failure returns 500, still sends the others, and is retried on the next call.
- Timeout: `sendMessage` passes an abort signal, `sendMediaGroup` does not, and an aborted send releases the claim.
- Message: Argentina time, escaping, and the after-midnight first line.

## Docs

- ARCHITECTURE "Jobs and long requests": the third job.
- BUSINESS_LOGIC: the reminder rule and its claim key.
- DECISIONS: why 5 minutes, why 00:00 is skipped, and why there is no Sentry monitor.

## Cutover (user, on cron-job.org)

After the production deployment: `GET <production URL>/api/cron/event-reminders`, every 5 minutes, header `Authorization: Bearer <CRON_SECRET>`, failure notifications on.

## Out of scope

- Reminders to individual members, or a choice of lead time per event.
- Changing the calendar form so an event can be saved without a time.
