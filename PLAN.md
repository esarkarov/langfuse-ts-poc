# Langfuse: Hands-on PoC Plan

**Topic:** 026 Langfuse ([research README](../README.md), [idea card](../../../ideas/026-langfuse.md))
**Author:** Elvin Sarkarov
**Date:** 2026-11-19
**Status:** Ready to start. Not started. No code written.

This plan expands the optional hands-on check in the README Recommendations. It does not change the topic's lifecycle status, which stays Quick Scan.

## Goal

Find out, by building a small Node.js app, whether Langfuse is worth using for LLM features in our JS/TS projects. The experiment should answer four practical questions:

- How hard is it to add Langfuse to a Node.js app?
- Do its traces help us find problems faster than plain logs?
- Can we change prompts without redeploying, and can we compare prompt versions on a small dataset?
- How much does it slow the app down, and how heavy is it to run ourselves?

The result is a short conclusion backed by what we measured, not by what the vendor says.

The PoC is expertise-building. No client demand is recorded.

Time box: about 1.5 working days including the write-up. Estimates, not measurements. Stop early if Step 0 fails (see decision rules).

## 1. Use cases to test

One small sample app, four scenarios. Each has a plain baseline, so we can see what Langfuse adds.

| Use case | What we check | Langfuse capability | Plain baseline |
|---|---|---|---|
| Tracing | Can we see each step, its latency, tokens and cost, and find a planted fault from the trace alone? | `@langfuse/tracing`, `@langfuse/otel` | Structured console logs |
| Prompt management | Can a prompt change go live without a redeploy? | Prompt versions and labels, `@langfuse/client` | Prompt in code or an env var |
| Evaluation | Can we compare two prompt versions on a small dataset and trust the judge scores? | Datasets, experiments, LLM-as-a-judge | A Vitest assertion or a manual read |
| Self-hosting | How heavy is it to run ourselves? | Docker Compose stack | Cloud Hobby tier |

Out of scope: agent graphs and MCP trace linking, SSO/SCIM and other enterprise features, production-scale load, a security assessment, comparisons with LangSmith or Phoenix (a separate scan), and DeepEval integration (see section 4).

## 2. PoC scope

### Sample app

A small Node.js 22 TypeScript project with fake data only.

- **Question answering:** about 10 short markdown files (an invented product FAQ). Keyword retrieval, one LLM call to answer, one stubbed tool call (`lookup_order`, canned JSON). Keep it under about 150 lines.
- **Planted faults:** a wrong retrieval, a slow tool call, and a tool that throws. Used to test whether a trace is enough to diagnose a problem.
- **LLM calls:** one small, cheap hosted model, using the provider SDK the team already uses. `@langfuse/openai` and the Vercel AI SDK are both documented routes. Pick one.
- **Optional:** a Next.js page with a thumbs-up button that sends a score through `@langfuse/browser`. Only if a React team cares.

### Architecture

```
data/docs/*.md + data/cases.json (inputs, human pass/fail labels)
        |
        v
  src/app.ts  --- spans (OTLP over HTTP) ---> Langfuse (Cloud Hobby, then local Docker)
        |                                          ^
        |-- fetch prompt by label -----------------|
        v                                          |
  scripts/run-experiment.ts  --- dataset run, scores
        |
        v
  results/*.csv (latency, memory, units, scores)
```

### Proposed layout

```
package.json
.env.example          # placeholders only
data/docs/*.md
data/cases.json       # 20 cases: 15 normal, 5 planted bad
src/app.ts            # pipeline, instrumented
src/instrumentation.ts
src/app-plain.ts      # same pipeline, no Langfuse (for E6)
scripts/run-experiment.ts
scripts/bench.ts
results/
docker/               # compose file for E5
NOTES.md              # exact versions and every difference from the docs
```

### Dependencies and setup

- Node.js 22 or newer. `@langfuse/otel` in JS/TS SDK v6 requires it.
- `@langfuse/tracing`, `@langfuse/otel`, `@langfuse/client`, and `@opentelemetry/sdk-node`.
- Langfuse Cloud, or self-hosted Langfuse v4.59.0 or later, for SDK v6.
- A Langfuse Cloud Hobby account, and Docker for E5.
- A test LLM key for the app and for the judge, kept in `.env`, never committed.
- Record Node, package, Docker image and Langfuse versions.

### Implementation steps

1. **Step 0: compatibility check (about 1 hour).** Empty repo, install the packages, run the official quickstart, and send one trace to Cloud. Record time to first trace, versions, and every step that differs from the docs. **If this fails after a fair attempt, stop and write up the blocker.**
2. **Build the sample app and dataset (about 2 hours).** Write 20 cases with human pass/fail labels before running any evaluator.
3. **E1 Tracing via the SDK (about 1 hour).** Nested observations, session and user ids. Then diagnose each planted fault using only the trace, and compare with diagnosing from console logs.
4. **E3 Prompt management (about 1 hour).** Create a prompt in the UI, fetch it by label, publish a new version, and measure time to live change. Stop Langfuse and see what the app does.
5. **E6 Overhead (about 2 hours).** Replace the LLM call with a fixed-delay stub. Run 200 or more requests with `app-plain.ts` and with `app.ts`, several runs each. Repeat with the Langfuse endpoint unreachable.
6. **E5 Self-hosting (about 2 hours).** Docker Compose on a laptop, point the app at it, run the load from E6, restart components one at a time.
7. **E2 Plain OTel path (optional, about 1 hour).** Send spans with `gen_ai.*` attributes through a standard OTel exporter, without the Langfuse SDK.
8. **E4 Evaluation (optional, about 3 hours).** Dataset of the 20 cases, an experiment for two prompt versions, one observation-level LLM-as-a-judge evaluator. Repeat the judge run three times.
9. **Write-up (about 2 hours).** Fill in `NOTES.md`. Move observed items into the README under "Observed by us" and "Evidence gaps", separate from reported ones.

## 3. JavaScript and TypeScript evaluation

Questions to answer from the experiment, not from docs. The README reports what the sources say. These are the checks.

| Area | What to observe |
|---|---|
| SDK fit | Does the OTel setup work as documented in plain Node.js? Does it work with Next.js and the Vercel AI SDK, if used? |
| Version compatibility | Which SDK and server versions work together. Anything that breaks on Node 22 or Langfuse v4. Errors and unclear messages. |
| Developer experience | Time to first trace. Lines of code added to the app. Quality of types and autocomplete. Whether the docs were enough. |
| Trace usefulness | Can we find a planted fault from the trace? Are tokens, cost and latency correct? Are nested steps shown as expected? |
| OTel portability | What shows up as generations on the plain OTel path, and what is lost or unparsed. |
| Browser | What `@langfuse/browser` can and cannot do for a React app. |

## 4. Coordination with other topics

- **028 DeepEval.** If 028 goes ahead, DeepEval could write scores into Langfuse. This plan does not test that. Use the same Langfuse project setup so the two scans do not duplicate work, and cross-reference the findings. 028 stays with its own scan.
- **014 (owned by Anton).** The evaluation consistency and cost findings from E4 are relevant to 014. Share them. Governance and evaluation-framework questions stay with 014.

## 5. What to measure

Agree the pass bars before running. The bars are proposals. With about 20 cases, results are directional only and must not be reported as accuracy figures.

| Criterion | How to measure | Proposed bar |
|---|---|---|
| Setup effort | Time from empty repo to first correct trace. Undocumented steps. | First trace in about 30 minutes; docs were enough. |
| Trace usefulness | Planted faults found from the trace alone. Time to diagnose, trace vs logs. | All 3 faults found; not slower than logs. |
| Data correctness | Compare token counts and latency in Langfuse with the provider response and our own timers. | Match within a small margin; report differences. |
| Prompt change | Time from edit to live change. Extra latency per fetch. Behaviour when Langfuse is down. | Change live without a deploy; app keeps working when Langfuse is down. |
| Overhead | p50 and p95 latency, memory, with and without instrumentation, several runs each. | Small next to a real LLM call (for example under 5%). Report spread. |
| Reliability | App behaviour with Langfuse slow or down. Crashes, timeouts, lost traces. | App keeps working. Lost traces are acceptable. |
| Self-hosting | RAM and CPU at idle and under load, time to get running, behaviour on component restart. | Runs on one machine; steps are documented. Report only otherwise. |
| Evaluation (E4) | Judge verdict vs our human labels on 20 cases; spread over 3 runs. | Report agreements, false passes and false fails separately. No claims about accuracy. |
| Cost | Units per traced request, and judge tokens per run. Project the monthly units at an assumed volume. | Compare with the [pricing page](https://langfuse.com/pricing) allowances. Check how units are counted in the docs. |

## 6. Risks and limitations to investigate

- **Data privacy.** On Cloud, prompts and responses leave our network. Use sample data only. Check which masking and retention controls exist and which Cloud region is used. Do not assume either.
- **Self-hosting.** Six components, with ClickHouse the heaviest. Check restart behaviour, upgrade steps and the issues Langfuse lists on its [troubleshooting page](https://js-sdk-v4-docs-snapshot.langfuse.com/self-hosting/troubleshooting-and-faq/).
- **Version churn.** The v4 migration changed SDKs, evaluators and APIs in 2026. Pin versions and record them.
- **Scalability.** A laptop run says little about production load. E5 and E6 are smoke tests, not capacity answers.
- **Judge reliability (E4).** Noise, sensitivity to wording, and self-preference if the app and judge share a model family. A threshold picked on 20 cases will not generalise.
- **Integration.** E2 checks whether the OTel path works without the Langfuse SDK, so we are not locked in.
- **Licence.** SCIM, audit logging and data retention policies need a commercial licence when self-hosted. Check whether a feature a team needs falls there.
- **Vendor claims.** Treat the performance claims as untested until E6 gives our own numbers.
- **Cost growth.** Units multiply with observations, scores and traced steps. Project the cost at 10x our test volume.

## 7. Conclusions the experiment should support

Decide these from the results.

| Outcome | Condition | Next step |
|---|---|---|
| **Worth a Deep Dive** | Step 0 passes. Traces find the planted faults. Overhead is small. Self-hosting is workable. | Propose a Deep Dive: a real service, a larger dataset, a production-like load, the privacy review. |
| **Worth watching** | Cloud works, but self-hosting is heavy, version churn is high, or evaluation is unconvincing. | Keep it as a Cloud-only option for non-sensitive data. Revisit after the v4 migration settles. |
| **Not a good fit now** | Setup is blocked, traces are wrong or incomplete, or overhead and cost outweigh the value over plain logs. | Stop. Record the reasons. Compare alternatives in a separate small scan. |

Also record:

- Where Langfuse adds value over plain logs and prompts in code, and where it does not.
- Which features earned a place in a first set for our team.
- Whether the OTel path is good enough to avoid the SDK.

## 8. Recommended next steps

1. **Run Step 0 first.** About 1 hour, and it settles setup and version compatibility before more work.
2. **Continue to E1, E3, E6 and E5 only if Step 0 passes.** These answer the main question. Do E2 and E4 last, only if time allows or a team needs them.
3. **Share with Anton (014)** the evaluation and cost findings, and cross-reference 028 for the shared Langfuse setup.
4. **Present** a short summary to the engineering team: what ran, the numbers from section 5, the decision from section 7. State the sample size and that results are directional.

Expected effort: about 1.5 days for one engineer. Expected value: a clear answer on whether Langfuse works in our Node.js stack, what it costs to run, and a small reusable setup.

## Rules for the PoC

- Sample data only, no real credentials, no client material.
- Record exact versions and every setup difference from the official docs.
- Do not claim anything that was not run. Report failures as results.
- Code changes: ask which existing files are needed first. This PoC starts from an empty folder, so no uploads are needed unless we reuse a project template.
