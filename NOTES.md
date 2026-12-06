# Langfuse PoC: notes

**Topic:** 026 Langfuse ([plan](PLAN.md), [research README](../README.md))
**Date:** 2026-11-19
**Status:** In progress. Step 0 and part of E6 done in a sandbox. E1, E3, E4 and E5 not run.

## Read this first

- Everything here was run in a cloud sandbox with no access to Langfuse Cloud or Docker registries. No trace reached a real Langfuse server.
- The overhead and failure tests ran against a **local stand-in receiver** (`scripts/otlp-stub.ts`). It accepts the OTLP/HTTP request and replies 200, 500, or slowly. It is not Langfuse, so it says nothing about server behaviour, ingestion delay or how traces look in the UI.
- The LLM call is a stub. No real model was called.
- All numbers are from one machine and are directional. Sample sizes are in the tables.

## Environment

| Item | Value |
|---|---|
| Machine | Linux sandbox, 2 vCPU (Intel Xeon), 8 GB RAM |
| Node.js / npm | 22.23.4 / 10.9.9 |
| TypeScript / tsx | 5.9.3 / 4.23.15 |
| `@langfuse/tracing`, `@langfuse/otel`, `@langfuse/client` | 6.1.1 (npm `latest` on 2026-11-19) |
| `@opentelemetry/sdk-node` | 0.223.2 (pinned, see below) |
| `@opentelemetry/exporter-trace-otlp-http`, `otlp-exporter-base` | 0.223.2 |
| `@opentelemetry/api` | 1.9.1 |
| `@opentelemetry/core`, `sdk-trace-base`, `resources` | 2.12.1 (transitive) |

## Step 0: differences from the docs

1. **The install conflicts out of the box.** On 2026-11-19, `npm install` of `@langfuse/tracing @langfuse/otel @langfuse/client @opentelemetry/sdk-node` failed with `ERESOLVE`. The docs' quickstart lists `@langfuse/tracing @langfuse/otel @opentelemetry/sdk-node` (we also added `@langfuse/client`; we did not retry without it).
   - Cause: `@langfuse/otel` 6.1.1 declares peers `@opentelemetry/exporter-trace-otlp-http` and `@opentelemetry/otlp-exporter-base` at `>=0.202.0 <0.300.0`. The latest `@opentelemetry/sdk-node` is 0.301.2, which needs `@opentelemetry/api` `>=1.10.0 <1.11.0` and pulls exporters above that range.
   - Fix used: pin `@opentelemetry/sdk-node` to 0.223.2 (newest below 0.300), with the two exporter packages at 0.223.2 and `@opentelemetry/api` 1.9.1. Install then succeeded with no peer warnings.
   - Consequence: following the docs literally with a floating `latest` fails today. Pin versions.
2. **Base URL variable.** The type definitions name `LANGFUSE_BASE_URL` (default `https://cloud.langfuse.com`), along with `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY`.
3. **Default span filter.** The type definitions say the processor by default exports only Langfuse spans, spans with `gen_ai.` attributes, and spans from known LLM instrumentors. This matters for E2 (plain OTel path). Not tested.
4. **Docs access.** Several docs pages were not fetchable from the sandbox, so the app was written against the installed type definitions. This is not a measure of developer experience.

## What was run

| Experiment | Status | Notes |
|---|---|---|
| Step 0 install and type-check | Done | See above. |
| App with 20 cases, 5 planted faults | Done (stub LLM) | 15 normal cases returned the expected fact. 3 wrong-retrieval cases did not. The tool-error case threw. The slow-tool case took about 1.5 s. |
| E1 tracing against real Langfuse | **Not run** | Needs Cloud keys or a local Langfuse. |
| E3 prompt management | **Not run** | Needs a Langfuse project. |
| E4 evaluation | **Not run** | Needs a Langfuse project and a real judge model. |
| E5 self-hosting | **Not run** | No Docker daemon in the sandbox, registries blocked. |
| E6 overhead and failure behaviour | Done against the stand-in | Below. |
| E2 plain OTel path | **Not run** | |

## Observed: what the SDK sends (stand-in receiver)

Decoded from the requests the stand-in received for the 20-case run.

- One batched `POST /api/public/otel/v1/traces`, gzip-compressed JSON, with an `Authorization` header.
- Payload for 20 requests: 5.8 KB on the wire, 69.8 KB decoded.
- 20 root spans, 20 retriever, 2 tool and 19 generation observations (the tool-error case never reached the LLM call). That matches what the app did.
- Attribute keys sent: `langfuse.observation.type`, `.input`, `.output`, `.metadata.fault`, `.model.name`, `.usage_details`, `langfuse.internal.is_app_root`, `session.id`, `user.id`.
- Whether Langfuse renders these correctly (cost, nesting, error status) is **not verified**.

## Observed: overhead (E6)

Stub LLM with 0 ms delay, so the numbers isolate instrumentation cost. Each request has 3 to 4 observations (root, retriever, generation, plus a tool call for order questions). 2,000 requests per run after 50 warm-up requests. Runs alternate plain and traced. Values are medians over the runs.

| Scenario | Mode | Runs | p50 ms | p95 ms | p99 ms | RSS MB |
|---|---|---|---|---|---|---|
| Sequential, receiver OK | plain | 5 | 0.025 | 0.049 | 0.070 | 122.4 |
| Sequential, receiver OK | traced | 5 | 0.075 | 0.180 | 0.475 | 130.6 |
| Concurrency 10, receiver OK | plain | 5 | 0.190 | 0.391 | 0.566 | 122.4 |
| Concurrency 10, receiver OK | traced | 5 | 0.760 | 3.372 | 6.130 | 130.6 |

- Sequential: about 0.05 ms added at p50 and about 0.13 ms at p95 per request. Ranges across runs did not overlap (plain p50 0.0249–0.0259 ms, traced 0.0745–0.0774 ms).
- Concurrency 10 is heavier because the work is pure CPU on one thread and the exporter shares the 2 vCPUs with the stand-in. Treat it as a stress case, not a realistic figure.
- Memory: about 8 MB more RSS with tracing loaded (includes loading the SDK modules).
- With a 20 ms stub LLM call (one run each, 600 requests): p50 20.20 ms plain and 20.48 ms traced.

What this means: the SDK's own per-request cost is a fraction of a millisecond here, which is small next to any real LLM call (not measured here). It does not include network cost to a real Langfuse server.

## Observed: failure behaviour (E6, traced, stand-in receiver)

| Receiver | Runs | Request errors | Added latency | Shutdown |
|---|---|---|---|---|
| Down (connection refused) | 3 | 0 | none visible | `shutdown()` took 2.8 s (median of 3); 4.4 s in two other single runs; rejected with `ECONNREFUSED` |
| Returns HTTP 500 | 3 | 0 | none visible | `shutdown()` took about 0.07 s, rejected with `Internal Server Error` |
| Accepts but replies after 5 s | 3 | 0 | none visible | `shutdown()` took about 5.05 s, rejected with `Request timed out` |

- In 12 s runs with a 20 ms stub LLM call (600 requests each) against a down, 500 and 20 s-delay receiver, the app finished with 0 request errors, no uncaught exceptions and no stderr output from the exporter. p50 stayed within 0.5 ms of the plain run (one run each).
- **The failure shows up only as a rejection from `NodeSDK.shutdown()`.** My first version of the bench did not catch it, and the process exited with code 1 at the end of the run. Any app using this setup needs a `try/catch` around shutdown.
- Lost traces were not counted. Whether spans are retried or dropped when the receiver is down was not checked.
- Not tested: a receiver that stays down for a long time, large queues, process kill, or behaviour inside a serverless runtime.

## Observed: E1, tracing on Langfuse Cloud EU (2026-12-06, reported by owner)

Setup: Langfuse Cloud EU, Hobby plan, UI v4.94.0. Node v26.13.0 on Windows. `@langfuse/*` 6.1.1, OTel SDK 2.12.1. Session `run-2026-12-06T17-36-21-874Z`: 20 cases, stub LLM, hand-written `src/app.ts`.

- 20 traces and 61 observations arrived. 2 observations have level ERROR.
- Each trace has root `answer-question`, `retrieve` (retriever) and `llm-answer` (generation). Order cases add `lookup_order` (tool).
- c16 to c18: `retrieve` output shows the wrong document.
- c19: `lookup_order` and the root are ERROR ("order service unavailable for 1042"). No `llm-answer` span.
- c20: root latency 1.50 s.
- Session view: 20 traces, 2.00 s, 1,602 input and 638 output tokens. Model `stub` has no cost.

Differences and issues

- OTel resource attributes appear in metadata: host name, pid, Node path, command line with local paths, process owner. `service.name` is `unknown_service:<node path>`. Not tested: how to set or remove them.
- Sibling spans with the same millisecond start are listed in the wrong order (`llm-answer` above `retrieve`).
- The root row in the table shows no model, tokens or cost. The detail view does.
- The tracing table is observation-based (Is Root Observation filter). Export is an events CSV.
- Dashboard percentiles for `lookup_order` come from 2 samples and are not usable.
- Root metadata includes the fault label, so the trace-only diagnosis test is not blind.

- c20 (checked later, reported by owner): root and `lookup_order` both take 1.50 s. `retrieve` takes 0 ms. `llm-answer` starts 1.50 s after the root. The slow step is visible in Tree, Timeline and Log view.

Not verified: real LLM calls, cost calculation for a real model name.

Not run (reported by owner)

- Trace-only diagnosis of c16 to c20 was not run blind. The fault evidence is visible in the traces, but they were read knowing the faults. This is about the E1 run above, where the fault label was still in root metadata. After the change in "Fault label and host details removed", a blind run has not been done either.
- The plain-log comparison (`PLAIN_LOG=1 LANGFUSE_ENABLED=0 npm run cases`) was not run.

## Langfuse agent skill: first use (2026-12-06)

**What the docs/skill say**

- Source: `github.com/langfuse/skills`, commit `efefd931f34be4107f69350d258af7f88e9b07cd` (2026-12-04). I read `skills/langfuse/SKILL.md` and `references/instrumentation.md`. The skill has no scripts. Its `allowed-tools` cover only langfuse.com doc fetches and read-only `@langfuse/cli` calls.
- Installed project-only: `.claude/skills/langfuse/` (copy of `skills/langfuse/`). Not installed globally.
- The skill asks for a baseline: model name, token usage, descriptive names, span hierarchy, correct observation types, masked sensitive data, and explicit trace input/output. It then asks to run the app, fetch the trace from Langfuse and audit it against `langfuse.com/docs/observability/best-practices` (fetched 2026-12-06).
- Best-practices page: verb-first names with no dynamic values, one generation per model call, input/output on the root observation, tags and metadata for filtering.
- The skill says to always use the latest SDK versions. We kept `@langfuse/*` pinned at 6.1.1 (project rule). No version was changed.

**What we observed**

- Output is in `src/app.skill.ts` (`answerTracedSkill`), next to the hand-written `src/app.ts`. Neither `app.ts` nor `app-plain.ts` was changed. It is not wired into `scripts/run-cases.ts` or the bench. `npm run typecheck` passes.
- Difference from the project rule: the folder is not a git repository, so the skill's work could not go on a separate branch. A separate file was used instead.
- Differences from the hand-written `app.ts`, found by checking it against the baseline and the best-practices page:
  - Names changed to verb-first and consistent: `retrieve-context`, `lookup-order` (was `lookup_order`), `generate-answer` (was `llm-answer`). Changing names would break any saved filter that targets the old ones.
  - Added `traceName`, `version` (`skill-1`) and tags (`coffee-faq`, `fault:<kind>`) through `propagateAttributes`. The `fault:<kind>` tag was removed again the same day (see "Fault label and host details removed").
  - Errors: the SDK sets OTel status ERROR when a wrapped function rejects (read in `@langfuse/tracing` 6.1.1 `wrapPromise`). The skill version also sets `level: "ERROR"` and `statusMessage` on the failing observation and on the root, then rethrows.
  - Added retrieval metadata (`corpusSize`, `returned`).
  - Effort: about 20 more lines than `app.ts`, mostly the error handling.
- Run: executed 3 questions (one plain, one with an order lookup, one with `tool-error`) against a local capture receiver, with dummy keys. 10 spans arrived. Types, parent/child nesting, names, tags, version, session, user, model name and usage details were as intended. The `tool-error` run produced `level=ERROR` and status code 2 on `lookup-order` and on the root, and no `generate-answer` span.

**Not done / not verified**

- No real Langfuse project was used (no keys in the shell). The skill's required step "fetch the trace from Langfuse and audit it" was not done. What was checked is the OTLP payload only, not how Langfuse shows it.
- Whether Langfuse maps OTel status code 2 alone to level ERROR (without the explicit `level`) was not tested.
- Not checked: masking of sensitive data (sample data only here), the `LANGFUSE_TRACING_ENVIRONMENT` setting, overhead of the extra attributes.

## Fault label and host details removed (2026-12-06)

**What the docs say**

- `@opentelemetry/sdk-node` 0.223.2 types (`build/src/types.d.ts`): `serviceName?: string` and `resourceDetectors: Array<ResourceDetector>`. In `build/src/sdk.js`, when `resourceDetectors` is not set and `OTEL_NODE_RESOURCE_DETECTORS` is not set, the default is `[envDetector, processDetector, hostDetector]`. A list given in the options replaces that default.
- Read from the installed package source and types. I did not check the OpenTelemetry website for this.

**What we observed**

- Before (reported from the E1 run on Langfuse Cloud, see above; I did not have the CSV export itself): host name, pid, Node path, command line with local paths and process owner appeared in metadata. `service.name` was `unknown_service:<node path>`. Root metadata held the fault kind.
- Change: `src/instrumentation.ts` now uses `serviceName: "langfuse-poc"` and `resourceDetectors: []`. `src/app.ts` and `src/app.skill.ts` send `metadata.caseId` on the root instead of the fault kind. The `fault:<kind>` tag is gone from `app.skill.ts`. `scripts/run-cases.ts` passes `caseId`. The fault kind is still passed to the pipeline and still written to the local CSV. `src/app-plain.ts` and `data/cases.json` are unchanged.
- `npm run typecheck` passes. `LANGFUSE_ENABLED=0 npm run cases` gave the same 20 lines as before the change (same `fact=` values and the same c19 error).
- `scripts/otlp-stub.ts` cannot show this. It lists only span attribute keys, not resource attributes, and it writes its file only on SIGTERM or SIGINT, which a background process on Windows did not receive. The traced run did reach it (c19 and c20 results as expected), but no listing was produced.
- Instead I used a throwaway receiver outside the project (not the stub) and ran `npm run cases` traced against it with dummy keys. It received 61 spans. Resource attributes were only `service.name=langfuse-poc` and `telemetry.sdk.language`, `telemetry.sdk.name`, `telemetry.sdk.version` (2.12.1). No `host.*` or `process.*` key was present. No key contained "fault". `langfuse.observation.metadata.caseId` was present.

**Observed on Langfuse Cloud (reported by owner, events CSV export, session `run-2026-12-06T18-14-14-293Z`)**

- Root metadata went from 19 keys to 7.
- Removed: `resourceAttributes.host.*`, `resourceAttributes.process.*` and `fault`.
- `service.name` is `langfuse-poc`. `caseId` is present.
- Results, token count (2,240) and fault outcomes match the first run. c20 took 1514 ms (first run: 1502 ms).
- Sessions export: `sessionDuration` (0.001, 0.002) does not match the UI (2.00 s, 1.51 s). The unit is unclear. Not used.

**Not verified**

- Metadata on child spans (the events export has root observations only).
- How `service.name` is displayed in the UI, and whether `caseId` can be filtered there.
- `src/app.skill.ts` on Cloud, and a traced run of it after the change (it typechecks, but only `app.ts` was run through `run-cases`).
- Whether the fault kind could still be inferred from trace content (for example the wrong document in `retrieve` output, which is the point of the test).
- The `OTEL_NODE_RESOURCE_DETECTORS` and `OTEL_RESOURCE_ATTRIBUTES` environment variables are ignored or overridden by the empty list in code. This was read from `sdk.js`, not run.

## Not verified

- Anything about a real Langfuse server: ingestion delay, rendering, cost calculation, evaluator behaviour, prompt fetch latency or caching.
- Real LLM calls. The `LLM_API_KEY` code path in `src/pipeline.ts` is untested.
- Production-like load, other Node versions, other OS.
- The effect of `@langfuse/openai`, the Vercel AI SDK or LangChain integrations.

## How to run the rest on your machine

1. `npm install` (versions are pinned in `package.json`).
2. Copy `.env.example` to `.env`. Create a Langfuse Cloud Hobby project, add the test keys, and set `LANGFUSE_BASE_URL` for your region. Optionally set `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` for any OpenAI-compatible endpoint. Use sample data only.
3. **E1:** `npm run cases`. It prints a session ID. Open the traces in Langfuse and try to diagnose the three planted faults from the trace alone (cases c16 to c20). Compare with `PLAIN_LOG=1 LANGFUSE_ENABLED=0 npm run cases`.
4. **E3:** create a prompt in the UI, fetch it with `@langfuse/client` (`langfuse.prompt.get`), and publish a new version. This is not yet scaffolded.
5. **E5:** start Langfuse with Docker Compose, point `LANGFUSE_BASE_URL` at it, and run `npm run cases` and `./scripts/run-bench.sh` while watching `docker stats`.
6. Fill in the human labels in `data/cases.json` before running any judge for E4.

Commands: `npm run typecheck`, `npm run stub`, `npm run bench`, `npm run cases`.
