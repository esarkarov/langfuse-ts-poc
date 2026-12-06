import { propagateAttributes, startActiveObservation } from "@langfuse/tracing";
import { buildMessages, callLlm, extractOrderId, lookupOrder, retrieve } from "./pipeline.js";
import type { AnswerContext } from "./app-plain.js";

type Observation = { update: (attrs: { level?: "ERROR"; statusMessage?: string }) => unknown };

function markError(obs: Observation, e: unknown): never {
  obs.update({ level: "ERROR", statusMessage: e instanceof Error ? e.message : String(e) });
  throw e;
}

export type TracedContext = AnswerContext & { caseId?: string };

export async function answerTracedSkill(question: string, ctx: TracedContext): Promise<string> {
  return propagateAttributes(
    {
      traceName: "answer-question",
      sessionId: ctx.sessionId,
      userId: ctx.userId,
      version: "skill-1",
      tags: ["coffee-faq"],
    },
    () =>
      startActiveObservation("answer-question", async (root) => {
        root.update({ input: question, metadata: { caseId: ctx.caseId } });
        try {
          const docs = await startActiveObservation(
            "retrieve-context",
            async (obs) => {
              obs.update({ input: question });
              const found = retrieve(question, ctx.docs, ctx.fault);
              obs.update({ output: found.map((d) => d.id), metadata: { corpusSize: ctx.docs.length, returned: found.length } });
              return found;
            },
            { asType: "retriever" },
          );

          const orderId = extractOrderId(question);
          const order = orderId
            ? await startActiveObservation(
                "lookup-order",
                async (obs) => {
                  obs.update({ input: { orderId } });
                  try {
                    const result = await lookupOrder(orderId, ctx.fault);
                    obs.update({ output: result });
                    return result;
                  } catch (e) {
                    markError(obs, e);
                  }
                },
                { asType: "tool" },
              )
            : null;

          const messages = buildMessages(question, docs, order);
          const res = await startActiveObservation(
            "generate-answer",
            async (gen) => {
              gen.update({ input: messages });
              try {
                const r = await callLlm(messages);
                gen.update({
                  model: r.model,
                  output: r.text,
                  usageDetails: { input: r.inputTokens, output: r.outputTokens },
                });
                return r;
              } catch (e) {
                markError(gen, e);
              }
            },
            { asType: "generation" },
          );

          root.update({ output: res.text });
          return res.text;
        } catch (e) {
          markError(root, e);
        }
      }),
  );
}
