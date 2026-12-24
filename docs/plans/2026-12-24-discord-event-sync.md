# Discord event sync

**Status:** approved 2026-12-24. **Size: Large** (schema change, server actions that write data, new external service).

**Order:** built from `master` in its own worktree while `feat/event-reminders` was open. That branch is merged (#186), this one is rebased on it, and the link in the 1-hour reminder (`formatEventReminder`) is included.

## Goal

When a member creates a Discord event in the calendar, the app also creates it in the club's Discord server, pointing at the usual voice channel. The calendar and the Telegram messages link straight to it. Editing or deleting the event in the app does the same in Discord.

## Decisions

From the user:

- **When:** a "Crear en Discord" control on `DISCORD` events, on by default for new events.
- **Who:** any member. As in the calendar, only the event's creator can edit, delete or retry.
- **Channel:** one fixed voice channel, set in configuration.
- **Bot:** the user can add it to the club's server.

Assumptions:

- **The app is the source of truth.** Changes made in Discord are not read back, and the next edit in the app overwrites them.
- **A Discord failure never blocks the calendar.** The event is saved, edited or deleted anyway and the member sees a warning. After a failed create or edit, the creator gets a "Reintentar" button.
- **Failed delete:** the app event is still deleted, and the warning asks the member to delete it in Discord by hand. Blocking instead would leave events nobody can delete if the bot loses access.
- **A time is required.** Discord needs a start time, and 00:00 Argentina time means "no time chosen" (same rule as the reminders). With the control on, a missing time, 00:00 or a past time is a form error.
- **Events that already started** are not changed in Discord. If one is moved to a new future time, a new Discord event is created.
- **Existing events** stay out of Discord until their creator edits them and turns the control on.
- **Turning the control off, or changing the type,** deletes the Discord event.
- **Long text:** Discord allows 100 characters in the title and 1000 in the description. Longer text is cut with "…" in Discord only.
- **Not configured means hidden.** Without the three Discord variables, the control does not appear and no calls are made. The PR can be merged before the bot exists.

Copy:

| Where | Text |
| --- | --- |
| Form control | Crear en Discord |
| Form error | Elegí una hora futura para crearlo en Discord |
| Link (calendar and Telegram) | Abrir en Discord |
| Failed create or edit | El evento se guardó, pero no se pudo actualizar Discord |
| Failed delete | El evento se eliminó, pero sigue en Discord. Borralo a mano. |
| Retry button | Reintentar en Discord |

## Rules touched

- BUSINESS_LOGIC "Calendar": the site remains the place events are edited.
- Every server action uses `serverAction`, authenticates itself and checks `createdBy`.
- New env vars go in `src/env.ts`, `tests/env.ts` and CI together.
- Previews never touch production services.

## Changes

1. **Schema**, migration `event_discord_sync`. On `Event`:
   - `discordSync Boolean @default(false)`: the member's choice
   - `discordEventId String?`: the Discord event, once created
   - `discordSyncFailed Boolean @default(false)`: the last attempt failed, so show the retry
2. **Env.** Optional `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_VOICE_CHANNEL_ID` in `src/env.ts`. Fake values in `tests/env.ts`, and CI if it lists vars separately.
3. **Discord client**, `src/lib/discord/client.ts`: plain `fetch` to API v10, no new dependency. Create, modify, delete and list scheduled events, with a 5 s timeout. Events are type `VOICE` and visible to the server only. The token never appears in errors or logs.
4. **Sync logic**, `src/lib/discord/sync-event.ts`: takes the event before and after the change and decides between create, modify, delete or nothing. It never throws: failures go to Sentry and come back as a result.
   - Modify gets a 404: the event was deleted in Discord, so create it again.
   - Delete gets a 404: already gone, counts as success.
   - Retrying a create first looks for a bot-created event with the same title, channel and start, so a create that timed out but worked is not duplicated.
   - A 429 counts as a failure; the member can retry.
5. **Actions**, `src/lib/actions/events/`: create, update and delete save first, then sync and store the outcome, then return `discordWarning` when it failed. New `retry-discord-sync.ts`, creator only. Validation in `src/lib/validations/events.ts`, enforced on the server too.
6. **Form.** The control in the create and edit sheets, shown only for type `DISCORD` when Discord is configured.
7. **Calendar.** `src/lib/api/events.ts` adds a `discordUrl` built on the server. The day popover and next events show "Abrir en Discord" for today's and future events, and the retry button to the creator after a failure.
8. **Telegram.** `formatEventMessage` and `formatEventReminder` add the link when the event has one.

## Tests

Tests first, one per rule:

- Only the creator can edit, delete or retry; signed-out calls do nothing in Discord.
- A Discord failure on create, edit or delete leaves the calendar change saved and returns the warning.
- The control off, another event type, or missing configuration makes no Discord call.
- No time, 00:00 Argentina time or a past time is refused with the control on, and accepted with it off.

Then:

- Sync decisions: edit, control turned off, type changed, 404 on modify and delete, already started, moved to the future, retry after a timed-out create.
- Client: request body, text cut at the limits, timeout, and no token in error messages.
- Telegram: link present only with a Discord event, in both messages.
- Integration: the new columns, and existing events defaulting to no sync.

## To confirm on the test server before opening the PR

Discord's docs did not settle these:

- The link format `https://discord.com/events/<server>/<event>`.
- Clearing a description on modify (`null` or an empty string).
- **Who can press "Start event"** when the bot is the creator. Discord cancels an event that nobody starts within a few hours. Joining the voice channel does not depend on it. If ordinary members cannot start it, bring the options to the user.

## Docs

- BUSINESS_LOGIC "Calendar" and "Telegram": the sync rules and the link.
- DECISIONS: one-way sync, a failure never blocks, one fixed channel. Rejected: importing from Discord (needs polling or an always-on bot), choosing the channel in the form.
- ARCHITECTURE: the Discord client, its env vars and what happens without them.
- CONVENTIONS: previews use a separate test server through Preview-scoped `DISCORD_*` vars.

## Setup (user)

1. Create a private Discord server for tests, with one voice channel.
2. In the Discord Developer Portal, create an application with a bot and copy its token.
3. Add the bot to both servers with these permissions: View Channels, Connect, Create Events, Manage Events.
4. Turn on Developer Mode in Discord, then copy the server ID and voice channel ID of each server.
5. In Vercel, set the three `DISCORD_*` variables: the club's server for Production, the test server for Preview. Put the test values in the local `.env` too.

Two applications, one per server, are safer: the preview token then has no access to the club's server.

## Out of scope

- Importing events created in Discord.
- Showing who is interested, or linking members' Discord accounts.
- Invites for people outside the server: the link only works for its members.
- Movie posters as covers, and posting club news to Discord channels.
- Repeating events.
