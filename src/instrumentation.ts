import { NodeSDK } from "@opentelemetry/sdk-node";
import { LangfuseSpanProcessor } from "@langfuse/otel";

let sdk: NodeSDK | null = null;

export function startTracing(): boolean {
  if (process.env.LANGFUSE_ENABLED === "0") return false;
  sdk = new NodeSDK({ serviceName: "langfuse-poc", resourceDetectors: [], spanProcessors: [new LangfuseSpanProcessor()] });
  sdk.start();
  return true;
}

export async function stopTracing(): Promise<{ ms: number; error: string }> {
  if (!sdk) return { ms: 0, error: "" };
  const t0 = performance.now();
  let error = "";
  try {
    await sdk.shutdown();
  } catch (e) {
    error = (e as Error).message || String(e);
  }
  return { ms: performance.now() - t0, error };
}
