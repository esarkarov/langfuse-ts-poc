import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const port = Number(process.env.STUB_PORT ?? 4318);
const mode = process.env.STUB_MODE ?? "ok";
const delayMs = Number(process.env.STUB_DELAY_MS ?? 0);
const out = process.env.STUB_OUT ?? `results/stub-${mode}.json`;

const needles = ["answer-question", "retrieve", "lookup_order", "llm-answer", "langfuse.observation.type", "langfuse.user.id", "langfuse.session.id", "gen_ai.usage", "langfuse.observation.usage_details", "langfuse.observation.model.name"];
const keys = new Set<string>();
const stats = {
  mode,
  requests: 0,
  bytes: 0,
  decodedBytes: 0,
  encodings: {} as Record<string, number>,
  contentTypes: {} as Record<string, number>,
  needles: {} as Record<string, number>,
  paths: {} as Record<string, number>,
  auth: false,
  attributeKeys: [] as string[],
};

const server = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    stats.requests++;
    const raw = Buffer.concat(chunks);
    stats.bytes += raw.length;
    const enc = String(req.headers["content-encoding"] ?? "none");
    const ct = String(req.headers["content-type"] ?? "none");
    stats.encodings[enc] = (stats.encodings[enc] ?? 0) + 1;
    stats.contentTypes[ct] = (stats.contentTypes[ct] ?? 0) + 1;
    let body = raw;
    try {
      if (enc === "gzip") body = gunzipSync(raw);
    } catch {}
    stats.decodedBytes += body.length;
    const text = body.toString("latin1");
    try {
      const j = JSON.parse(body.toString("utf8"));
      for (const rs of j.resourceSpans ?? []) for (const ss of rs.scopeSpans ?? []) for (const s of ss.spans ?? []) for (const a of s.attributes ?? []) keys.add(a.key);
    } catch {}
    for (const n of needles) stats.needles[n] = (stats.needles[n] ?? 0) + text.split(n).length - 1;
    stats.paths[req.url ?? ""] = (stats.paths[req.url ?? ""] ?? 0) + 1;
    stats.auth = stats.auth || Boolean(req.headers.authorization);
    const reply = () => {
      if (mode === "error") {
        res.writeHead(500, { "content-type": "application/json" });
        res.end("{}");
      } else {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
      }
    };
    if (delayMs > 0) setTimeout(reply, delayMs);
    else reply();
  });
});

const finish = () => {
  stats.attributeKeys = [...keys].sort();
  writeFileSync(out, JSON.stringify(stats, null, 2));
  process.exit(0);
};
process.on("SIGTERM", finish);
process.on("SIGINT", finish);
server.listen(port, () => console.log(`otlp stub on ${port} mode=${mode} delay=${delayMs}`));
