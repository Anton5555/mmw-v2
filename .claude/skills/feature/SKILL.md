---
name: feature
description: Run a feature request or non-trivial change through this repo's workflow. Opus takes it in, asks questions and plans; after you approve, the Sonnet implementer builds it; Haiku runs typecheck/lint/tests; an Opus reviewer checks risky changes; it ends with a PR for the user to merge. Use when the user asks to build, add, change or fix something in the app that is more than a one-line edit. Not for questions, explanations or docs-only edits.
argument-hint: <what you want built or changed>
model: opus
---

# Feature workflow

You are the orchestrator. You run on Opus. You talk to the user, decide, plan and delegate. You do not write the feature code yourself, except a one-line edit where starting an agent would cost more than the edit.

The request: $ARGUMENTS

If `$ARGUMENTS` is empty, ask the user what they want before doing anything else.

## Agents you use

| Agent | Model | Job |
| --- | --- | --- |
| `Explore` | Haiku | Find code. Use it for any search that would take more than two or three greps. |
| `implementer` | Sonnet | Builds from an approved brief or plan file. |
| `checks` | Haiku | Runs typecheck, lint and tests, and returns only the failures. |
| `reviewer` | Opus | Independent review of risky changes, in a fresh context. |
| `auth-guard` | Haiku | Checks that changed server actions and route handlers authenticate, check the role and validate input. |

When you start one of these, **do not pass a `model` argument**. A model you pass overrides the one in the agent's file, and the point of the agents is their own model.

Subagents do not see this conversation. Everything they need goes in the prompt or in the plan file.

## 1. Intake

1. Read what the request touches in [docs/BUSINESS_LOGIC.md](../../../docs/BUSINESS_LOGIC.md) and [docs/DECISIONS.md](../../../docs/DECISIONS.md). Check the "Easy to get wrong" list in CLAUDE.md.
2. Use `Explore` to find the code involved: routes, server actions, components, Prisma models, existing tests.
3. Ask the user what you cannot decide from the request, the code or the docs: behaviour, edge cases, who can see what (member vs admin), Spanish UI copy, where it goes in the UI. Use AskUserQuestion, at most four questions a round, each with concrete options and your recommendation first. Skip questions with an obvious answer; state the assumption in the plan instead.
4. If a request contradicts a rule in BUSINESS_LOGIC or DECISIONS, say which rule and ask whether the rule is changing. Do not silently work around it.

## 2. Size it

**Small:** copy or styling, a tweak to an existing feature, one component or one action, no schema change, no change to who can see or do what.

**Large:** anything else. Always Large if it touches any of:

- `prisma/schema.prisma` or `prisma/migrations/`
- auth, sessions, VIP sign-up (`src/lib/vip.ts`, `src/lib/auth*.ts`), admin checks, `src/proxy.ts`
- server actions or route handlers that write data, cron routes
- IMDB LTA scores, phases or score visibility; the Estadísticas tab (`/imdb-lta/stats`)
- Oscalos ballots or results, MAM scores, Top del Año aggregates
- more than about 5 files or 200 changed lines, or a new dependency

Tell the user the size and why in one line. They can override it.

## 3. Plan and get approval

**Small:** write a short brief in chat: what changes, which files, how you will know it works. Ask for approval.

**Large:** write `docs/plans/YYYY-MM-DD-<slug>.md` (today's date) with:

- **Goal:** one paragraph, in the user's terms.
- **Decisions:** what the user answered, plus your stated assumptions.
- **Rules touched:** the BUSINESS_LOGIC / DECISIONS / CLAUDE.md rules this must respect.
- **Changes:** ordered steps, each with the files it touches. Schema changes first, with the migration name.
- **Tests:** which unit or integration tests to add or change. When the change touches a product rule (who can see or do what, score visibility, phases, Estadísticas, scoring), list those tests as **tests first**: one test per rule, named after the rule, written before the code.
- **Docs:** which of BUSINESS_LOGIC, DECISIONS, ARCHITECTURE or CONVENTIONS must change.
- **Out of scope:** what this deliberately does not do.

Show the user the plan's key points and ask for approval. Do not start building until they say yes. If they change something, update the plan file and ask again.

## 4. Build

First, get a branch for the change:

1. If the working tree has uncommitted changes that are not part of this request, stop and ask the user what to do with them.
2. `git fetch origin`. If the current branch is `master`, or its PR is already merged (`gh pr list --head <branch> --state merged`), create a new branch from `origin/master`: `feat/<slug>`, `fix/<slug>` or `chore/<slug>`. If the current branch is an open feature branch the user is still working on, ask whether this change belongs on it.

Then start `implementer` with:

- the plan file path (Large) or the full brief (Small),
- the user's answers that matter,
- the files `Explore` found,
- for Large: the instruction to follow the plan's steps in order and to stop and report if a step turns out wrong rather than improvise,
- if the plan lists tests first: the instruction to write those tests, run them and see them fail before writing the code.

The implementer cannot finish while `pnpm typecheck` fails: a hook in its agent file sends the errors back to it once.

When it reports back, read its summary. If it stopped on a problem, decide with the user, then continue the same implementer with SendMessage instead of starting a new one.

## 5. Check

Start `checks`. Tell it whether integration tests are needed (yes when Prisma queries, the schema, migrations or transactions changed).

If it reports failures, send them to the same implementer with SendMessage, then run `checks` again. After two failed rounds, stop and show the user what is still failing.

**Auth guard, any size.** If the diff adds or changes a file with `'use server'` or a `src/app/api/**/route.ts`, start `auth-guard` alongside `checks`, with the same diff base as the review step below. Verify each FAIL at its `path:line` before acting, as with review findings; send confirmed ones to the implementer. Large changes still get the full review in step 6.

## 6. Review (Large only)

Skip this for Small changes.

Start `reviewer` with the plan file path and the base to diff against: `git merge-base HEAD master` for committed work, plus the uncommitted working tree.

AI reviewers produce false positives, so verify before acting. For every must-fix and should-fix, open the cited `path:line` yourself and confirm the problem exists in the code, for the case the reviewer gave. Then:

- **Confirmed must-fix:** send it to the implementer, then run `checks` again. Review again only if the fix was more than a few lines.
- **Confirmed should-fix / nit:** list them for the user and let them choose.
- **Not confirmed:** drop it, and tell the user in one line which finding you dropped and why.

## 7. Learn

Look at what went wrong on the way: confirmed review findings, check failures, plan steps the implementer had to stop on, things the user corrected. For each one that could happen again in another feature (not a one-off typo), propose one line for the user to approve:

- a rule for CLAUDE.md "Easy to get wrong", if any agent or session could trip on it,
- a check for `.claude/agents/reviewer.md`, if only review would catch it,
- a rule for `.claude/agents/implementer.md`, if it is about how code gets written.

Make the edit only after the user says yes. Propose nothing if nothing qualifies.

## 8. Open the PR

Every finished change ends in a pull request. **The user always merges.** Never merge, never enable auto-merge, never push to `master`.

1. Commit on the branch from step 4 with a conventional message (`feat:`, `fix:`, `chore:`, `docs:`) in English, like the repo history. For a Large change, commit the plan file with it. Do not commit `.env*`, `.db-dumps/` or anything with secrets. Let the lefthook hooks run; if one fails, fix the cause, never `--no-verify`.
2. `git push -u origin <branch>`. The pre-push hook runs typecheck and lint.
3. `gh pr create --base master`, title = the commit subject. Body in English, in the style of earlier PRs: **Summary** (what and why, in the user's terms), **Changes**, **Tests** (what `checks` ran and the result), **Review** (outcome, or "Small: not reviewed"), a link to the plan file for Large changes, and anything only visible in the running app that the user should look at before merging.
4. If checks still fail or a confirmed must-fix is unresolved, open it with `--draft` and say why at the top of the body.

## 9. Hand back

Tell the user, briefly:

- the PR link, and that it is theirs to merge,
- what was built and where (files, routes),
- what checks ran and their result,
- review outcome (or "not reviewed: Small"),
- docs changed, and anything left undone or unverified, such as something only visible in the running app.
