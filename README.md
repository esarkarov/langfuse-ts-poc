# Langfuse TypeScript PoC

A small Node.js and TypeScript app for testing Langfuse tracing.

## What it does

The app is a coffee-shop FAQ assistant with invented data:

- Keyword retrieval over 10 markdown files.
- A stubbed `lookup_order` tool that returns canned JSON.
- One LLM call. By default this is a stub, so no LLM key is needed.

The same pipeline exists in three versions:

- `src/app-plain.ts`: no tracing. The baseline for the overhead test.
- `src/app.ts`: traced with Langfuse through OpenTelemetry.
- `src/app.skill.ts`: a tracing variant written with the Langfuse agent skill.

## Requirements

- Node.js 22 or newer.
- To send traces: a Langfuse Cloud project (the Hobby plan is free) or a self-hosted Langfuse v4.59.0 or later. Only Cloud was tested.

## Quick start

```
npm install
npm run typecheck
```

### Run without Langfuse

Create `.env` with one line:

```
LANGFUSE_ENABLED=0
```

Run the 20 cases:

```
npm run cases
```

Expected output:

- 20 case lines, then a last line with `tracing=false`.
- c01–c15: `fact=true`.
- c16–c18 (`wrong-retrieval`): `fact=false`.
- c19 (`tool-error`): `error=order service unavailable for 1042`.
- c20 (`slow-tool`): about 1.5 s, `fact=true`.

Each run also writes `results/cases-<run>.csv`.

### Run with Langfuse Cloud

1. Create a project and API keys in Langfuse.
2. Copy `.env.example` to `.env` and fill it in:

   ```
   LANGFUSE_PUBLIC_KEY=pk-lf-...
   LANGFUSE_SECRET_KEY=sk-lf-...
   LANGFUSE_BASE_URL=https://cloud.langfuse.com
   LANGFUSE_ENABLED=1
   ```

3. Run `npm run cases`.
4. The last line prints a session ID. Filter by it in Langfuse (Tracing or Sessions).

Keys belong to one region, and the base URL must match it. Europe is `https://cloud.langfuse.com`, US is `https://us.cloud.langfuse.com` and Japan is `https://jp.cloud.langfuse.com`.

## Configuration

| Variable                                     | Purpose                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | Project API keys.                                                                           |
| `LANGFUSE_BASE_URL`                          | Langfuse region or self-hosted URL.                                                         |
| `LANGFUSE_ENABLED`                           | `0` turns tracing off.                                                                      |
| `PLAIN_LOG`                                  | `1` prints console logs from the plain version.                                             |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`   | Optional OpenAI-compatible endpoint. Without a key the stub is used. This path is untested. |
| `LLM_STUB_DELAY_MS`                          | Fixed delay for the stub LLM. Default 0.                                                    |

The npm scripts load `.env`. A variable already set in your shell takes priority over `.env`.

## Test cases

`data/cases.json` has 20 cases:

| Case    | Type              | What it tests                                                 |
| ------- | ----------------- | ------------------------------------------------------------- |
| c01–c15 | Normal            | Questions with a clear answer in the docs.                    |
| c16–c18 | `wrong-retrieval` | Retrieval returns the wrong document, so the answer is wrong. |
| c19     | `tool-error`      | `lookup_order` throws for order 1042.                         |
| c20     | `slow-tool`       | `lookup_order` takes about 1.5 s for order 2077.              |

The `humanLabel` field is empty on purpose. Fill it before any LLM-judge run. The fault kind is kept in the local CSV and is not sent to Langfuse. Traces carry only `caseId`.

## Scripts

| Command             | What it does                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` | Type checks `src` and `scripts`.                                                                                 |
| `npm run cases`     | Runs the 20 cases and writes a CSV.                                                                              |
| `npm run bench`     | Compares plain and traced requests and writes JSONL to `results/`. See `scripts/run-bench.sh` for the scenarios. |
| `npm run stub`      | Starts a local OTLP receiver for offline tests.                                                                  |

## Layout

```
src/
  pipeline.ts          retrieval, order lookup, LLM call (shared)
  app-plain.ts         pipeline without tracing
  app.ts               pipeline with Langfuse tracing
  app.skill.ts         tracing variant written with the Langfuse skill
  instrumentation.ts   OpenTelemetry setup and shutdown
scripts/               case runner, bench, local OTLP receiver
data/                  FAQ docs (docs/*.md) and the 20 cases
results/               benchmark output and case CSVs
PLAN.md                the hands-on plan
NOTES.md               exact versions, observations, differences from the docs
CLAUDE.md              rules for working in this repo with Claude Code
```

## Versions

Pinned in `package.json`. Keep them exact. Do not use `^` ranges. If you install a package, use `npm install --save-exact`.

| Package                                                                     | Version |
| --------------------------------------------------------------------------- | ------- |
| `@langfuse/client`, `@langfuse/otel`, `@langfuse/tracing`                   | 6.1.1   |
| `@opentelemetry/sdk-node`, `exporter-trace-otlp-http`, `otlp-exporter-base` | 0.223.2 |
| `@opentelemetry/api`                                                        | 1.9.1   |
| `tsx`                                                                       | 4.23.15 |
| `typescript`                                                                | 5.9.3   |
| `@types/node`                                                               | 22.20.5 |

## Troubleshooting

- **Last line says `tracing=false`.** `LANGFUSE_ENABLED=0` is set, in `.env` or in your shell. Set it to `1`.
- **`shutdownError` on the last line.** The keys or the base URL are wrong, for example keys from one region with the URL of another. Tracing starts even with no keys, and the failure shows only when the exporter shuts down.
- **The editor shows "Cannot find name 'process'" but `npm run typecheck` passes.** The editor is using a different TypeScript version. Run "TypeScript: Select TypeScript Version", choose the workspace version, then restart the TS server.
