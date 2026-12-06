import { appendFileSync } from "node:fs";
import { startTracing, stopTracing } from "../src/instrumentation.js";
import { answerPlain } from "../src/app-plain.js";
import { loadDocs } from "../src/pipeline.js";

const mode = process.env.BENCH_MODE === "traced" ? "traced" : "plain";
const scenario = process.env.BENCH_SCENARIO ?? "none";
const n = Number(process.env.BENCH_N ?? 500);
const warmup = Number(process.env.BENCH_WARMUP ?? 50);
const concurrency = Number(process.env.BENCH_CONCURRENCY ?? 1);

if (mode === "plain") process.env.LANGFUSE_ENABLED = "0";
const tracing = startTracing();
const { answerTraced } = await import("../src/app.js");
const run = mode === "traced" ? answerTraced : answerPlain;

const docs = loadDocs();
const questions = [
  "How long does standard shipping take in the EU?",
  "Can I return an opened bag?",
  "Where is order 1042?",
  "How many points give a 5 EUR discount?",
];

async function one(i: number): Promise<number> {
  const t0 = performance.now();
  await run(questions[i % questions.length], { docs, sessionId: `bench-${i % 20}`, userId: "bench-user" });
  return performance.now() - t0;
}

for (let i = 0; i < warmup; i++) await one(i);

const times: number[] = [];
let errors = 0;
let next = 0;
const t0 = performance.now();
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (next < n) {
      const i = next++;
      try {
        times.push(await one(i));
      } catch {
        errors++;
      }
    }
  }),
);
const wall = performance.now() - t0;

const mem = process.memoryUsage();
process.stderr.write(`loop-done mode=${mode} scenario=${scenario}\n`);
const stopped = await stopTracing();
times.sort((a, b) => a - b);
const pct = (p: number) => times[Math.min(times.length - 1, Math.floor((p / 100) * times.length))];
const row = {
  mode,
  scenario,
  tracing,
  n,
  concurrency,
  errors,
  mean_ms: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(4),
  p50_ms: +pct(50).toFixed(4),
  p95_ms: +pct(95).toFixed(4),
  p99_ms: +pct(99).toFixed(4),
  wall_ms: +wall.toFixed(1),
  rss_mb: +(mem.rss / 1048576).toFixed(1),
  heap_mb: +(mem.heapUsed / 1048576).toFixed(1),
  shutdown_ms: +stopped.ms.toFixed(1),
  shutdown_error: stopped.error,
};
appendFileSync(process.env.BENCH_OUT ?? "results/bench.jsonl", JSON.stringify(row) + "\n");
console.log(JSON.stringify(row));
