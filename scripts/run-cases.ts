import { readFileSync, writeFileSync } from "node:fs";
import { startTracing, stopTracing } from "../src/instrumentation.js";
import { loadDocs, type Fault } from "../src/pipeline.js";
import { answerPlain } from "../src/app-plain.js";

interface Case {
  id: string;
  question: string;
  expectedFact: string;
  fault: Fault;
  humanLabel: "pass" | "fail" | null;
}

const tracing = startTracing();
const { answerTraced } = await import("../src/app.js");
const run = tracing ? answerTraced : answerPlain;

const cases: Case[] = JSON.parse(readFileSync("data/cases.json", "utf8"));
const docs = loadDocs();
const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const rows = ["id,fault,ms,factFound,error,humanLabel,answer"];
const csv = (s: string) => `"${s.replace(/"/g, '""').replace(/\n/g, " ")}"`;

for (const c of cases) {
  const t0 = performance.now();
  let answer = "";
  let error = "";
  try {
    answer = await run(c.question, { docs, fault: c.fault, sessionId: runId, userId: "poc-user", caseId: c.id });
  } catch (e) {
    error = (e as Error).message;
  }
  const ms = Math.round(performance.now() - t0);
  const found = answer.toLowerCase().includes(c.expectedFact.toLowerCase());
  rows.push([c.id, c.fault ?? "", ms, found, csv(error), c.humanLabel ?? "", csv(answer)].join(","));
  console.log(`${c.id} ${c.fault ?? "-"} ${ms}ms fact=${found}${error ? ` error=${error}` : ""}`);
}

const stopped = await stopTracing();
writeFileSync(`results/cases-${runId}.csv`, rows.join("\n") + "\n");
console.log(`tracing=${tracing} session=${runId} shutdown=${stopped.ms.toFixed(0)}ms${stopped.error ? ` shutdownError=${stopped.error}` : ""}`);
