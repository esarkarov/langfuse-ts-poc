import { propagateAttributes, startActiveObservation } from "@langfuse/tracing";
import { buildMessages, callLlm, extractOrderId, lookupOrder, retrieve } from "./pipeline.js";
import type { AnswerContext } from "./app-plain.js";

export type TracedContext = AnswerContext & { caseId?: string };

export async function answerTraced(question: string, ctx: TracedContext): Promise<string> {
  return propagateAttributes({ sessionId: ctx.sessionId, userId: ctx.userId }, () =>
    startActiveObservation("answer-question", async (root) => {
      root.update({ input: question, metadata: { caseId: ctx.caseId } });

      const docs = await startActiveObservation(
        "retrieve",
        async (obs) => {
          obs.update({ input: { question } });
          const found = retrieve(question, ctx.docs, ctx.fault);
          obs.update({ output: found.map((d) => d.id) });
          return found;
        },
        { asType: "retriever" },
      );

      const orderId = extractOrderId(question);
      const order = orderId
        ? await startActiveObservation(
            "lookup_order",
            async (obs) => {
              obs.update({ input: { orderId } });
              const result = await lookupOrder(orderId, ctx.fault);
              obs.update({ output: result });
              return result;
            },
            { asType: "tool" },
          )
        : null;

      const messages = buildMessages(question, docs, order);
      const res = await startActiveObservation(
        "llm-answer",
        async (gen) => {
          gen.update({ input: messages });
          const r = await callLlm(messages);
          gen.update({
            model: r.model,
            output: r.text,
            usageDetails: { input: r.inputTokens, output: r.outputTokens },
          });
          return r;
        },
        { asType: "generation" },
      );

      root.update({ output: res.text });
      return res.text;
    }),
  );
}
