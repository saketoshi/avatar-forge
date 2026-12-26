// Builds every character in examples/ and one page to talk to them all.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const run = (...args) => execFileSync(process.execPath, ["bin/avatar-forge.mjs", ...args], { cwd: fileURLToPath(new URL("..", import.meta.url)), stdio: "inherit" });
const names = ["bright-clerk", "quiet-researcher", "worrying-helper", "bike-shop", "photo-listener"];
for (const n of names) {
  const pack = `examples/${n}/illustration.json`;
  const drawn = existsSync(new URL(`../${pack}`, import.meta.url)) ? ["--illustration", pack] : [];
  run("build", `examples/${n}/personality.json`, `examples/${n}/design.json`, "--out", `dist/${n}`, ...drawn);
}
run("demo", ...names.map((n) => `dist/${n}`), "--out", "dist/avatars.html", ...process.argv.slice(2));
