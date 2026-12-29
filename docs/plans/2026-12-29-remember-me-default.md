# Email sign-in keeps the session by default

## Goal

A member who signs in with email and does not touch the checkbox stays signed in for 90 days, extended while they use the app, as DECISIONS says. Today they get a 1-day session that never extends. Issue #203.

## Answers and assumptions

- The checkbox stays, ticked by default, relabelled "Mantener la sesión iniciada" (option 1 of the issue). Unticking it still gives a 1-day session for shared computers.
- With `type="email"` the browser would replace our Spanish error with its own popup, so the form gets `noValidate` and "Ingresa un email válido" still shows.
- The label is not linked to the checkbox today, so tapping the text does nothing. It becomes the form's `FormLabel`, which links them.
- Existing short sessions are not converted: those members sign in once more. `/api/auth/clear-session` already drops the old "don't remember" cookie with the rest, so the new session slides normally.

## Rules touched

- DECISIONS "90-day sliding sessions": the form now follows it. `src/lib/auth.ts` does not change.

## Changes

1. `src/lib/validations/auth.ts`: `rememberMe` defaults to `true`.
2. `src/app/(auth)/sign-in/page.tsx`: default `true`, new label through `FormLabel`, `type="email"` and `autoComplete="email"` on the email, `autoComplete="current-password"` on the password, `noValidate` on the form.

## Tests

Tests first:

- `src/app/(auth)/sign-in/page.test.tsx`: submitting without touching the box calls `signIn.email` with `rememberMe: true`; unticking it through its label sends `false`. A malformed email shows the Spanish message and does not call `signIn.email`.
- `src/lib/validations/auth.test.ts`: `signInSchema` defaults `rememberMe` to `true` and keeps an explicit `false`.

## Browser test

Local app on a free port with its URL variables overridden, local Postgres:

- Sign in without touching the box: the session row expires in about 90 days and there is no "don't remember" cookie.
- Sign out, untick, sign in: the row expires in about 1 day.
- Malformed email, wrong password, tapping the label, phone width.

## Docs

`docs/DECISIONS.md`, "90-day sliding sessions": the checkbox, its default, and why it was not removed. `docs/ARCHITECTURE.md`: the session line mentions the 1-day exception.

## CI time

A few jsdom and in-memory cases in existing files: no measurable change.

## Out of scope

Session settings, Google sign-in, converting existing sessions, the sign-up and password reset forms.
