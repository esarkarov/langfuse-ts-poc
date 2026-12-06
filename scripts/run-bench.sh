#!/usr/bin/env bash
# E6: overhead and reliability against a local stand-in OTLP receiver (not a real Langfuse server).
set -u
cd "$(dirname "$0")/.."
RUNS=${RUNS:-5}
N=${N:-2000}
OUT=${BENCH_OUT:-results/bench.jsonl}
export LANGFUSE_PUBLIC_KEY=pk-lf-test LANGFUSE_SECRET_KEY=sk-lf-test LANGFUSE_BASE_URL=http://localhost:4318
export BENCH_N=$N BENCH_OUT=$OUT LLM_STUB_DELAY_MS=${LLM_STUB_DELAY_MS:-0}

start_stub() { STUB_PORT=4318 STUB_MODE=$1 STUB_DELAY_MS=${2:-0} STUB_OUT=results/stub-$3.json npx tsx scripts/otlp-stub.ts >/dev/null 2>&1 & STUB_PID=$!; sleep 2; }
stop_stub() { pkill -TERM -f otlp-stub.ts; sleep 1; }

scenario() { # name stubmode stubdelay concurrency runs
  local name=$1 mode=$2 delay=$3 conc=$4 runs=$5
  if [ "$mode" != "none" ]; then start_stub "$mode" "$delay" "$name"; fi
  for i in $(seq 1 "$runs"); do
    for m in plain traced; do
      BENCH_MODE=$m BENCH_SCENARIO=$name BENCH_CONCURRENCY=$conc npx tsx scripts/bench.ts >/dev/null 2>>results/bench.err
    done
  done
  if [ "$mode" != "none" ]; then stop_stub; fi
  echo "done $name"
}

scenario receiver-ok ok 0 1 "$RUNS"
scenario receiver-ok-c10 ok 0 10 "$RUNS"
scenario receiver-slow-5s ok 5000 1 3
scenario receiver-500 error 0 1 3
scenario receiver-down none 0 1 3
