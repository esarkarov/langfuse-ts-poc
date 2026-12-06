# CLAUDE.md

Hands-on PoC for research topic 026 (Langfuse). Owner: Elvin Sarkarov, EPAM Technology Research Group.
This is an expertise-building demo. No client demand is recorded.

## What this is

A small TypeScript app that answers questions for an invented coffee-shop FAQ. It has keyword retrieval, a fake order lookup tool and a stub LLM. The same pipeline runs in two ways, so we can compare them:

- `src/app-plain.ts`: no tracing. This is the baseline for the overhead test (E6). Do not add Langfuse code here.
- `src/app.ts`: traced with Langfuse through OpenTelemetry (`src/instrumentation.ts`).

Plan: `PLAN.md`. Findings and exact versions: `NOTES.md`.

## Commands

- `npm install`
- `npm run typecheck`
- `npm run cases`: runs the 20 cases in `data/cases.json`, writes `results/cases-<run>.csv`
- `npm run bench`: plain vs traced overhead
- `npm run stub`: local OTLP receiver for offline tests

Node 22 or higher is required. There is no test suite. `npm run typecheck` must pass after every change.

## Rules

- Sample data only. No real credentials, no real customer data.
- Never read, print, commit or move `.env`. Keys go in `.env` only (see `.env.example`).
- Keep dependency versions pinned. If a version changes, record the new version and the reason in `NOTES.md`.
- Keep the fault cases (c16–c20) and the empty `humanLabel` values in `data/cases.json`. Do not fill labels. The owner does that.
- Change only what was asked. Do not add comments to source code unless asked.
- Before changing code, say which files you will touch.
- Record every difference from the official docs in `NOTES.md`, with the exact version and date.
- In `NOTES.md` and any README text, keep "what the docs say" separate from "what we observed". Do not claim anything we did not run.
- Do not move the topic status (Quick Scan, Deep Dive and so on). That is a group decision.

## Langfuse skill (third-party, untrusted)

The Langfuse agent skill is published by Langfuse at `github.com/langfuse/skills`. We treat it as third-party code:

- Install it only in this project, not globally.
- Read its `SKILL.md` and any scripts before relying on it.
- It needs `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` and `LANGFUSE_BASE_URL` in the shell environment. Use a project-scoped key from the test project only.
- `src/app.ts` is already instrumented by hand. When the skill is asked to add or change tracing, work on a separate git branch. Do not touch `src/app-plain.ts`.
- Keep the skill's output apart from our hand-written version: compare the two (spans, attributes, effort) and write the result in `NOTES.md` as an observation.
- Use the skill for the later experiments too: prompt management (E3) and evaluation (E4).
