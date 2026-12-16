---
name: decide
description: Record a product or technical decision made outside the code (in a chat, a call, a Telegram thread, your own head) as a GitHub issue labelled `decision`, with no branch or PR. Checks it against the docs and the open decisions first. The PR that builds it later closes the issue and writes the rule into the docs. Use when the user says something was decided, or asks to record, log or note a decision. Not for building it: that is /feature.
argument-hint: <what was decided>
---

# Record a decision

The decision: $ARGUMENTS

If `$ARGUMENTS` is empty, ask the user what was decided before doing anything else.

## How decisions live in this repo

- **Built** decisions are in the docs: the rule in [docs/BUSINESS_LOGIC.md](../../../docs/BUSINESS_LOGIC.md), the why and what was rejected in [docs/DECISIONS.md](../../../docs/DECISIONS.md). The docs describe only what this tree does.
- **Decided but not built** decisions are open GitHub issues labelled `decision`. This skill writes them. No branch, no commit, no PR.
- When a `/feature` PR builds one, its body says `Closes #N`, and the same PR moves the rule into BUSINESS_LOGIC and the why into DECISIONS.
- A decision that changes no code ("we will not add public profiles") also gets the `decision:docs-only` label. The next `/feature` PR that edits DECISIONS.md offers to record it and close it.

**The repo is public, and so are its issues.** Never put member names, emails, scores or other personal data in an issue, and no secrets or env values. Say "a member", "the admins", "the club".

## 1. Check it against what exists

1. Read the sections of BUSINESS_LOGIC, DECISIONS and CLAUDE.md "Easy to get wrong" that the decision touches.
2. List the open decisions: `gh issue list --label decision --state open --limit 100 --json number,title,body`.
3. Sort out what you found:
   - **Changes a current rule:** normal. Quote the rule and its file under **Changes** in the issue. Do not edit the docs now: the PR that builds the decision does.
   - **Conflicts with an open decision:** ask the user whether the new one replaces it. If yes, it goes under **Supersedes**.
   - **Same as an open decision:** do not create a duplicate. Offer to add what is new as a comment on that issue (`gh issue comment <n>`) or to edit its body.
   - **Already true in the code:** say so, and ask whether they still want it recorded (usually as `decision:docs-only`, to add the missing why to DECISIONS).

## 2. Ask only what is missing

Use AskUserQuestion, at most four questions in one round, each with concrete options and your recommendation first. Ask only what changes what gets built, or who can see or do what (member vs admin, score visibility, Estadísticas). Do not ask about details the build can settle later; list those under **Open questions** instead. If the user does not know yet, that is fine: it goes under **Open questions** too.

## 3. Create the issue

Labels: `decision`, plus `decision:docs-only` when nothing needs to be built. If a label is missing, create it: `gh label create decision --color 5319e7 --description "Decided, not built yet"` or `gh label create decision:docs-only --color c5def5 --description "Decision with nothing to build; record it in DECISIONS.md"`.

Title: `Decision: <the decision, in a few words>`, in English.

Body, in English (Spanish UI copy stays in Spanish, in quotes):

```md
**Decided:** YYYY-MM-DD (today), <where, in general terms: "in chat", "club call">

## Decision
<What will be true once it is built. Specific: names, numbers, who can do what.>

## Why
<The reason the user gave. If they gave none, write "Not stated.">

## Rejected
<Options considered and dropped, each with why. "None discussed." if none.>

## Changes
<Current rules this will change, quoted, with file and section. "None: adds a new rule." if none.>

## Supersedes
<#N for an open decision it replaces, or a DECISIONS.md heading. Leave the section out if none.>

## Open questions
<What the build still has to settle. Leave the section out if none.>
```

Create it with `gh issue create --title "..." --label decision [--label decision:docs-only] --body-file <file in the scratchpad>`. The user asked for it by running this skill, so create it without asking again, unless step 1 raised something they have not answered.

## 4. Supersede

For each open decision issue it replaces: `gh issue comment <old> --body "Superseded by #<new>."`, then `gh issue close <old> --reason "not planned"`. A replaced decision that is already built (in DECISIONS.md) stays there until the PR that builds the new one updates it; the **Supersedes** section points that PR at it.

## 5. Report

One or two lines: the issue link, its labels, what it supersedes, and the open questions it lists. Nothing is committed, so there is nothing to merge.
