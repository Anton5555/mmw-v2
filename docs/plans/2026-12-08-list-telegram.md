# Telegram messages for collaborative lists

## Goal

When an admin starts an open list, the bot posts an announcement in the club's Telegram group with the rules, the link, the owner and the premise. While the list is open, the bot posts each movie someone adds. It also posts when the admin closes the list and when it gets approved.

## Decisions

From the user (8 Dec 2026):

- Messages go to the club group, `TELEGRAM_CHAT_ID`. The user says the LTA chat and the general chat are the same group.
- One message per add, only while the list is **OPEN**. The owner's edits during review are not posted.
- Post on close and on approve as well.
- New branch `feat/list-telegram` from `master`, because #131 is merged.

Assumptions:

- **Only open lists are announced.** A "Lista completa" (batch, created already `PUBLISHED`) gets no announcement, since nobody can add to it.
- **Send-once:** the announcement, close and approve messages each claim a key in the existing `ImdbLtaNotification` idempotency table: `list-open:<id>`, `list-close:<id>:<closedAt ISO>` and `list-approve:<id>`. The close key includes the time because a list can be reopened and closed again. No schema change; the model's doc comment changes to say it also holds list keys. Adds are not claim-keyed, because a movie can only be added once per list.
- **Failure handling:**
  - Add, close and approve send in `after()`, fire-and-forget. A failure is logged and the claim released, and the user action still succeeds, like want-to-watch today.
  - The announcement is awaited. If it fails, the list is still created, and the create action returns `ok: true` with `telegramFailed: true`. The form toasts "Lista creada, pero el anuncio de Telegram falló". An admin can press **Reenviar anuncio** on the open list's page. The button shows for admins while the list is OPEN and `list-open:<id>` is not claimed.
- **Link:** `${NEXT_PUBLIC_APP_URL}/lists/<id>`, rendered as `<a>` when it is https, otherwise as `<code>`, the same as `formatBatchVoteLink`.
- **Escaping:** every user-supplied value goes through `escapeHtml` (list name, description, user names, movie titles).
- **Per-add message:** includes the movie year, the adder's name, and the list name without a link, to keep it short.
- The copy below fixes "deña" → "dueña" and keeps the user's tone.

### Announcement (HTML, parse_mode HTML)

```
🎬 <b>NICO ANNIA PRESENTS</b>
<b>MÍRALOS LISTAR</b> · Edición <b>{name}</b>

⚠️ <b>CUMPLAN LAS REGLAS</b>
Primero van las reglas, que se cumplen a rajatabla. No porque yo me ponga la gorra, sino para hacerlo más fácil y laburar entre todos. Bah, un poco sí.

<b>Reglas</b>
1️⃣ Las películas se agregan en la web: {link "Abrir la lista"}. Hay un buscador lindo; si la película no aparece, peguen el ID de IMDb (tt…). Cada vez que alguien agrega una, el bot avisa acá quién fue.
2️⃣ Se cierra en unas horas, cuando un admin quiera.
3️⃣ Después, el dueño o la dueña de la lista la cura y la aprueba cuando esté OK.
━━━━━━━━━━━━━━━━━━
👤 Esta lista es a pedido de <b>{owner}</b>.
📝 <b>La premisa:</b> <i>{description}</i>

Gracias, vuelvan prontos. 🍿
```

### Per add

```
🎞️ <b>{adder}</b> agregó <b>{title}</b> ({year}) a <i>{name}</i>
```

### Close

```
🔒 Se cerró <b>{name}</b> con {n} películas. Ahora la revisa <b>{owner}</b>, que puede sumar o sacar lo que haya quedado afuera.
```

Use "1 película" for a single movie. If the list has no owner, the second sentence becomes "Ahora la revisa un admin."

### Approve

```
✅ <b>{name}</b> está lista: {n} películas. {link "Verla en la web"}
```

## Rules touched

- CLAUDE.md:
  - Server actions return `{ ok, error }`.
  - Authenticate inside every action.
  - New env vars need the env checklist. None are expected: `TELEGRAM_CHAT_ID` and `NEXT_PUBLIC_APP_URL` exist.
- BUSINESS_LOGIC "Telegram":
  - Claim keys live in `ImdbLtaNotification`.
  - A unique violation means "already sent".
- BUSINESS_LOGIC "Collaborative lists": the permission matrix is unchanged. Retrying the announcement is admin-only.

## Changes

1. **Formatting and sending** in `src/lib/api/list-notifications.ts`:
   - Pure formatters: `formatListOpenMessage`, `formatListMovieAddedMessage`, `formatListClosedMessage`, `formatListApprovedMessage`.
   - `listUrl(id)`.
   - Senders: `notifyListOpened(listId)`, `notifyListMovieAdded(listId, movieId, userId)`, `notifyListClosed(listId, closedAt)`, `notifyListApproved(listId)`, and `isListOpenAnnounced(listId)`.
   - Move `claimNotification`, `releaseNotification` and `sendClaimed` from `imdb-lta-notifications.ts` into a shared `src/lib/api/telegram-claims.ts` that takes a `chatId`. The LTA file imports them and keeps its behaviour.
2. **Actions:**
   - `create-list.ts`: after an open list is created, `await notifyListOpened`. On failure, return `{ ok: true, telegramFailed: true }`.
   - `add-list-movie.ts`: `after(() => notifyListMovieAdded(...))`, only when the list status was OPEN.
   - `close-list.ts`: `after(() => notifyListClosed(...))`.
   - `approve-list.ts`: `after(() => notifyListApproved(...))`.
   - New `resend-list-announcement.ts`: admin-only, list must be OPEN, returns `{ ok, error }`.
   - The close key uses a `closedAt = new Date()` taken in `close-list.ts` right after `setListStatus` succeeds, so a list that is reopened and closed again gets a new key. `List` has no timestamp column for this, and adding one is not worth a migration.
3. **UI:**
   - `create-list-form.tsx`: handle `telegramFailed`.
   - `list-collab-panel.tsx`: admin-only **Reenviar anuncio** button while OPEN and not announced. `lists/[id]/page.tsx` passes `announced`.
4. **Schema comment:** update the `ImdbLtaNotification` doc comment. This is a comment only; no migration.

## Tests

Tests first:

- `list-notifications.test.ts`, one test per rule:
  - "the announcement includes the rules, the link, the owner and the premise"
  - "user text in messages is HTML-escaped"
  - "the announcement is sent once per list"
  - "a failed announcement releases the claim so it can be resent"
  - "close message counts movies and names the owner"
  - "a reopened list that closes again posts a second close message"
  - "approve message links to the list"
  - "messages go to TELEGRAM_CHAT_ID"
- `list-actions.test.ts`:
  - "adding to an open list posts the movie"
  - "adding during review does not post"
  - "a complete list is not announced"
  - "create returns telegramFailed when the announcement fails, and the list still exists"
  - "only admins can resend the announcement, only while open"
- The existing `imdb-lta-notifications.test.ts` must still pass after the claim helpers move.

## Docs

- BUSINESS_LOGIC "Telegram": the list messages and their keys.
- BUSINESS_LOGIC "Collaborative lists": point to the Telegram section.
- DECISIONS: one line on why owner edits during review are not posted.

## Out of scope

- Editing or deleting Telegram messages.
- Images or album posts.
- Announcing "Lista completa".
- Any change to the LTA chat routing.
