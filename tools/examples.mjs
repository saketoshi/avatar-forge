// Builds every character in examples/ and one page to talk to them all.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const run = (...args) => execFileSync(process.execPath, ["bin/avatar-forge.mjs", ...args], { cwd: fileURLToPath(new URL("..", import.meta.url)), stdio: "inherit" });
const names = ["kansai-clerk", "quiet-researcher", "worrying-helper"];
for (const n of names) run("build", `examples/${n}/personality.json`, `examples/${n}/design.json`, "--out", `dist/${n}`);
run("demo", ...names.map((n) => `dist/${n}`), "--out", "dist/avatars.html", ...process.argv.slice(2));
