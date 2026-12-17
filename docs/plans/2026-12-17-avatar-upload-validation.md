# Validate avatar uploads on the server

## Goal

The profile form's avatar upload (`updateUser` in `src/lib/api/users.ts`, called by `updateUserAction`) trusts the client: the file extension comes from the file name and the S3 `ContentType` from `file.type`, with no type or size check on the server, and the object is stored `public-read`. A member could store HTML or SVG in the public bucket. Also, the form allows 5 MB but Next's server action body limit defaults to 1 MB, so 1–5 MB photos fail today. Make the server the gate: only real JPEG, PNG or WebP images, size-capped, with extension and content type set by the server.

## Decisions

- Allowed: JPEG, PNG, WebP. Detected from the file's **magic bytes** (first 12 bytes), not from `file.type` or the name: JPEG `FF D8 FF`; PNG `89 50 4E 47 0D 0A 1A 0A`; WebP `RIFF....WEBP` (bytes 0–3 `52 49 46 46`, 8–11 `57 45 42 50`). Extension and `ContentType` come from the detected type (`jpg`/`image/jpeg`, `png`/`image/png`, `webp`/`image/webp`). GIF, SVG, HEIC etc. are refused.
- Max size: **4 MB** (Vercel caps function request bodies at 4.5 MB). Client and server use the same constant.
- Raise the server action body limit so 4 MB files arrive: `experimental.serverActions.bodySizeLimit` in `next.config.ts` (check the exact key and accepted format in `node_modules/next/dist/docs/` for this Next version before writing it). Use `'4.5mb'`.
- Copy (Spanish): server refusals return `{ ok: false, error }` from `updateUserAction` (never throw): wrong type → `La imagen tiene que ser JPG, PNG o WebP.`; too big → `La imagen no puede pesar más de 4 MB.` Client toasts use the same strings; the file input `accept` becomes `image/jpeg,image/png,image/webp`.
- Old-avatar deletion: only delete when the stored image URL starts with `${env.STORAGE_PUBLIC_URL}/users/` (today a Google avatar URL would be passed as a garbage key). Delete the old object only after the new upload and DB update succeed is out of scope — keep the current order, just add the prefix guard.

## Rules touched

- CLAUDE.md: authenticate inside every server action (already done); server actions return `{ ok, error }` for expected failures.
- docs/ARCHITECTURE "Security".

## Changes

1. `src/lib/uploads/avatar.ts` (new): `AVATAR_MAX_BYTES = 4 * 1024 * 1024`, `detectImageType(bytes: Uint8Array): { ext, contentType } | null`, and `class AvatarValidationError extends Error` (or a result type) carrying the Spanish message.
2. `src/lib/utils/s3.ts`: `uploadFile` takes an explicit `contentType` (and optionally a `Buffer` body) instead of reading `file.type`. Check other callers of `uploadFile` (`grep -rn uploadFile src`) and pass their current type explicitly so behaviour does not change for them.
3. `src/lib/api/users.ts` `updateUser`: when `data.image instanceof File`, check size, read bytes once, detect type, refuse with the error, build the key as `${randomUUID()}.${ext}`, upload with the detected content type. Add the prefix guard on deletion.
4. `src/lib/actions/users/update-user.ts`: map the avatar validation error to `{ ok: false, error: <message> }` before the generic catch.
5. `src/components/profile-form.tsx`: use `AVATAR_MAX_BYTES` and the shared messages; tighten `accept`; keep the instant client check as a convenience.
6. `next.config.ts`: the body size limit.

## Tests (tests first)

- `src/lib/uploads/avatar.test.ts`: "detects JPEG/PNG/WebP from magic bytes", "refuses SVG, HTML, GIF and empty input even when named .png".
- `src/lib/actions/users/update-user.test.ts` (extend; mock S3 and prisma as the existing tests do): "an HTML file named avatar.png is refused and nothing is uploaded", "a file over 4 MB is refused", "a valid PNG is uploaded with content type image/png and a .png key", "a Google avatar URL is not passed to deleteFile".

## Docs

- docs/ARCHITECTURE.md "Security": one bullet on avatar uploads (types by magic bytes, 4 MB, server-set content type, `bodySizeLimit`).

## Out of scope

- Image resizing/re-encoding, moving uploads to direct-to-storage, changing the bucket ACL.

## Added after review

The review found that `User.image` could be set by a member through Better Auth's HTTP `/api/auth/update-user`, so a member could plant another member's storage URL and have it deleted on their next upload. Fixed in this change:

- New avatar keys are `users/<userId>/<uuid>.<ext>`; the old object is deleted only when it is under the member's own `<userId>/` folder. Legacy flat keys are left in storage when replaced.
- A Better Auth `hooks.before` (`blockClientImage` in `src/lib/auth.ts`) refuses `image` on HTTP `/update-user` and `/sign-up/email` calls (those carry `ctx.request`); the server-side `auth.api.updateUser` call in `updateUserAction` has no `request` and keeps working.
