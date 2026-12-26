// Checks that read the files and open no browser.
import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { HtmlValidate } from "html-validate";

const KEYS = [/\bsk-[A-Za-z0-9_-]{20,}/, /\bgh[pousr]_[A-Za-z0-9]{30,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bAIza[0-9A-Za-z_-]{35}\b/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];
const PERSONAL = [/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/, /(?<![\w-])0\d{1,4}-\d{1,4}-\d{4}(?![\w-])/];

const linter = new HtmlValidate({
  extends: ["html-validate:standard"],
  // Style preferences, not faults.
  rules: { "no-inline-style": "off", "long-title": "off", "require-sri": "off", "no-trailing-whitespace": "off", "attribute-boolean-style": "off", "doctype-style": "off", "void-style": "off", "no-raw-characters": "off" },
});

export const dataOf = (html) => {
  const found = html.match(/<script id="data"[^>]*>([\s\S]*?)<\/script>/);
  try { return found && JSON.parse(found[1]); } catch { return null; }
};

export async function staticChecks(page) {
  const html = readFileSync(page.html, "utf8");
  const data = dataOf(html);
  // Voice and wasm files are carried as long quoted base64, where any short pattern turns up by chance.
  const readable = html.split('"').filter((s) => s.length < 2000 || /[^A-Za-z0-9+/=]/.test(s.slice(0, 2000))).join('"');
  const secrets = [...KEYS.filter((p) => p.test(readable)), ...PERSONAL.filter((p) => p.test(JSON.stringify(data) ?? ""))].map(String);

  let quoted = [];
  if (page.evidence) {
    const { subject, evidence } = JSON.parse(readFileSync(page.evidence, "utf8"));
    if (subject?.kind === "self") quoted = evidence.filter((e) => e.text.length >= 12 && html.includes(JSON.stringify(e.text).slice(1, -1).replace(/</g, "\\u003c"))).map((e) => e.id);
  }

  const lint = await linter.validateString(readable, page.html);
  const problems = lint.results.flatMap((r) => r.messages).map((m) => `${m.line}行 ${m.ruleId}: ${m.message}`);

  let packageErrors = null;
  if (page.packageDir && page.root) {
    const r = spawnSync(process.execPath, ["bin/avatar-forge.mjs", "validate", page.packageDir], { cwd: page.root, encoding: "utf8" });
    packageErrors = r.status === 0 ? [] : [r.stderr.trim()];
  }
  return {
    size_mb: statSync(page.html).size / 1e6,
    data_missing: data ? [] : ["id=data のJSONが読めません"],
    secrets, evidence_quotes: quoted, html_problems: problems, package_errors: packageErrors,
  };
}
