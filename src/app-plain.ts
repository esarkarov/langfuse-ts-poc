import { buildMessages, callLlm, extractOrderId, lookupOrder, retrieve, type Doc, type Fault } from "./pipeline.js";

export interface AnswerContext {
  docs: Doc[];
  fault?: Fault;
  sessionId?: string;
  userId?: string;
}

export async function answerPlain(question: string, ctx: AnswerContext): Promise<string> {
  const t0 = Date.now();
  const docs = retrieve(question, ctx.docs, ctx.fault);
  const orderId = extractOrderId(question);
  const order = orderId ? await lookupOrder(orderId, ctx.fault) : null;
  const res = await callLlm(buildMessages(question, docs, order));
  if (process.env.PLAIN_LOG === "1") {
    console.log(JSON.stringify({ q: question, docs: docs.map((d) => d.id), order, ms: Date.now() - t0, tokens: [res.inputTokens, res.outputTokens] }));
  }
  return res.text;
}
