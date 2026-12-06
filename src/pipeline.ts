import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export type Fault = "wrong-retrieval" | "slow-tool" | "tool-error" | null | undefined;

export interface Doc {
  id: string;
  text: string;
}

export interface LlmResult {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const stop = new Set(["the", "a", "an", "is", "are", "do", "does", "can", "i", "how", "what", "for", "of", "in", "to", "you", "your", "my", "we", "it"]);

export function loadDocs(dir = join(process.cwd(), "data", "docs")): Doc[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ id: f.replace(/\.md$/, ""), text: readFileSync(join(dir, f), "utf8") }));
}

export function retrieve(question: string, docs: Doc[], fault: Fault, k = 2): Doc[] {
  const q = words(question).filter((w) => !stop.has(w));
  const scored = docs.map((d) => {
    const dw = new Set(words(d.text));
    return { d, score: q.filter((w) => dw.has(w)).length };
  });
  scored.sort((a, b) => (fault === "wrong-retrieval" ? a.score - b.score : b.score - a.score));
  return scored.slice(0, k).map((s) => s.d);
}

export function extractOrderId(question: string): string | null {
  return question.match(/order\s+(\d{4})/i)?.[1] ?? null;
}

export async function lookupOrder(id: string, fault: Fault): Promise<{ id: string; status: string; eta: string }> {
  if (fault === "slow-tool") await sleep(1500);
  if (fault === "tool-error") throw new Error(`order service unavailable for ${id}`);
  return { id, status: "shipped", eta: "2026-11-24" };
}

export function buildMessages(question: string, docs: Doc[], order: unknown) {
  const context = docs.map((d) => d.text).join("\n---\n");
  const system = "Answer using only the context. Be brief.";
  const user = `Context:\n${context}\n${order ? `Order: ${JSON.stringify(order)}\n` : ""}Question: ${question}`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export async function callLlm(messages: { role: string; content: string }[]): Promise<LlmResult> {
  const apiKey = process.env.LLM_API_KEY;
  if (apiKey) {
    const base = process.env.LLM_BASE_URL ?? "https://api.openai.com/v1";
    const model = process.env.LLM_MODEL ?? "";
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, temperature: 0 }),
    });
    if (!res.ok) throw new Error(`LLM request failed: ${res.status}`);
    const json: any = await res.json();
    return {
      text: json.choices[0].message.content as string,
      model: json.model ?? model,
      inputTokens: json.usage?.prompt_tokens ?? 0,
      outputTokens: json.usage?.completion_tokens ?? 0,
    };
  }
  const delay = Number(process.env.LLM_STUB_DELAY_MS ?? 0);
  if (delay > 0) await sleep(delay);
  const user = messages[messages.length - 1].content;
  const firstFact = user.split("\n").find((l) => l.length > 40 && !l.startsWith("Context") && !l.startsWith("#")) ?? "";
  const orderLine = user.split("\n").find((l) => l.startsWith("Order:"));
  const text = orderLine ? `${orderLine} ${firstFact}` : firstFact;
  return {
    text,
    model: "stub",
    inputTokens: words(messages.map((m) => m.content).join(" ")).length,
    outputTokens: words(text).length,
  };
}
