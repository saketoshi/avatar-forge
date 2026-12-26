// Lighthouse on a throttled phone profile. It needs http, so the page is served from this machine for the run.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import lighthouse from "lighthouse";
import { launch } from "./browser.mjs";

export async function lighthouseRun(html) {
  const body = readFileSync(html);
  const server = createServer((req, res) => { req.url === "/" ? res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body) : res.writeHead(204).end(); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = 9300 + Math.floor(Math.random() * 600);
  const browser = await launch([`--remote-debugging-port=${port}`]);
  try {
    const { lhr } = await lighthouse(`http://127.0.0.1:${server.address().port}/`, { port, output: "json", logLevel: "error", onlyCategories: ["performance", "accessibility", "best-practices"] });
    if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
    // null means Lighthouse could not finish the category, which is not a score of 0.
    const score = (id) => (lhr.categories[id].score === null ? null : Math.round(lhr.categories[id].score * 100));
    const failed = Object.values(lhr.categories).filter((c) => c.id !== "performance").flatMap((c) => c.auditRefs).map((r) => lhr.audits[r.id]).filter((a) => a.score === 0 && a.scoreDisplayMode === "binary").map((a) => `${a.id}: ${a.title}`);
    return { lh_performance: score("performance"), lh_accessibility: score("accessibility"), lh_best_practices: score("best-practices"), lcp_ms: lhr.audits["largest-contentful-paint"].numericValue, cls: lhr.audits["cumulative-layout-shift"].numericValue, lh_failed: failed };
  } finally { await browser.close(); server.close(); }
}
