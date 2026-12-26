// Turns "what to compare" into pages on disk. A target is an .html file, a checkout of this repository, or a git ref.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dataOf } from "./static.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
// Downloads kept by hash. Versions before voice/assets existed look here for the voice; the recogniser is here too.
export const voiceCache = join(repo, ".cache");
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** One entry per character: a page can hold several, chosen with the buttons in #cast. */
function cast(html) {
  const data = dataOf(readFileSync(html, "utf8"));
  if (!Array.isArray(data) || data.length < 2) return [page(html)];
  return data.map((d, index) => ({ ...page(html), name: d.persona?.character_name ?? `${index + 1}人目`, index, packageDir: null, evidence: null }));
}

function page(html, extra = {}) {
  const stem = html.replace(/\.html$/, "");
  const evidence = `${stem}.private/evidence.json`;
  return { name: basename(stem), html, packageDir: existsSync(join(stem, "manifest.json")) ? stem : null, evidence: existsSync(evidence) ? evidence : null, index: 0, ...extra };
}

/** The 3D view's packages and models are installed by `npm run setup:3d`; another version borrows this checkout's. */
function lend3d(root) {
  const part = "packages/avatar-view-vrm";
  for (const [own, borrowed] of [["node_modules"], ["assets/models"]].map(([p]) => [join(root, part, p), join(repo, part, p)])) {
    if (existsSync(own)) continue;
    if (!existsSync(borrowed)) throw new Error("3Dの素材がありません。先に「npm run setup:3d」を実行してください");
    symlinkSync(borrowed, own);
  }
}

function buildAll(root, out, views) {
  mkdirSync(out, { recursive: true });
  if (!existsSync(join(root, "node_modules"))) run("npm", ["ci", "--no-audit", "--no-fund"], root);
  const cli = (...args) => run(process.execPath, ["bin/avatar-forge.mjs", ...args], root);
  const carriesVoice = existsSync(join(root, "voice/assets"));
  const voiced = cli("--help").includes("--with-voice") && (carriesVoice || existsSync(voiceCache));
  if (voiced && !carriesVoice && !existsSync(join(root, ".cache"))) symlinkSync(voiceCache, join(root, ".cache"));
  const illustrated = cli("--help").includes("--illustration");
  // The doll comes with the 3D parts.
  const solid = views.some((v) => v === "3d" || v === "doll") && cli("--help").includes("--with-3d");
  if (solid) lend3d(root);
  const examples = join(root, "examples");
  const pages = [];
  for (const name of readdirSync(examples).sort()) {
    const input = ["personality.json", "design.json"].map((f) => join(examples, name, f));
    if (!input.every(existsSync)) continue;
    const dir = join(out, name);
    try {
      const drawing = join(examples, name, "illustration.json");
      cli("build", ...input, "--out", dir, ...(illustrated && existsSync(drawing) ? ["--illustration", drawing] : []));
      cli("demo", dir, "--out", `${dir}.html`);
      // Only the voice check opens the copy that carries the voice, so sizes and speeds stay those of the plain page.
      if (voiced) cli("demo", dir, "--with-voice", "--out", `${dir}.voice.html`);
      pages.push(page(`${dir}.html`, { root, ...(voiced ? { voiceHtml: `${dir}.voice.html` } : {}) }));
      if (views.length) {
        const file = `${dir}.views.html`;
        cli("demo", dir, ...(solid ? ["--with-3d"] : []), "--out", file);
        for (const view of views) pages.push({ ...page(file), name: `${name}-${view}`, view });
      }
    } catch (error) {
      pages.push({ name, buildError: String(error.stderr || error.message).trim() });
    }
  }
  return pages;
}

/**
 * The page of `before` that `page` is compared with. Characters are matched by name, except that a file with one
 * character is compared with another such file whatever the two are called.
 */
export const pairOf = (page, now, before) => before?.pages.find((p) => (now.single && before.single ? p.view === page.view : p.name === page.name)) ?? null;

/** Each page as it opens, and once more for every look asked for. */
const inViews = (pages, views) => pages.flatMap((p) => [p, ...views.map((view) => ({ ...p, name: `${p.name}-${view}`, view }))]);

/** Returns {label, pages:[{name, html, packageDir, evidence, root} | {name, buildError}], cleanup}. */
export function resolveTarget(spec, work, { views = [] } = {}) {
  const path = resolve(spec);
  if (existsSync(path) && statSync(path).isFile()) {
    const pages = cast(path);
    return { label: basename(path), single: pages.length === 1, pages: inViews(pages, views), cleanup() {} };
  }
  if (existsSync(join(path, "bin/avatar-forge.mjs"))) {
    let label = basename(path);
    try {
      label = run("git", ["rev-parse", "--short", "HEAD"], path).trim();
      if (run("git", ["status", "--porcelain", "--", ".", ":!qa"], path).trim()) label += "+変更中";
    } catch { /* not a git checkout */ }
    return { label, pages: buildAll(path, join(work, "build"), views), cleanup() {} };
  }
  if (existsSync(path)) {
    const pages = readdirSync(path).filter((f) => f.endsWith(".html")).sort().flatMap((f) => inViews(cast(join(path, f)), views));
    if (!pages.length) throw new Error(`${spec} にHTMLがありません`);
    return { label: basename(path), pages, cleanup() {} };
  }
  let commit;
  try { commit = run("git", ["rev-parse", "--verify", "--end-of-options", `${spec}^{commit}`], repo).trim(); } catch { throw new Error(`${spec} は、HTML、フォルダ、gitの版のどれでもありません`); }
  const tree = join(work, "tree");
  mkdirSync(dirname(tree), { recursive: true });
  run("git", ["worktree", "add", "--detach", tree, commit], repo);
  const cleanup = () => { try { run("git", ["worktree", "remove", "--force", tree], repo); } catch { /* left for git worktree prune */ } };
  try {
    // The same lockfile means the same dependencies, so an installed copy can be shared.
    const lock = (dir) => readFileSync(join(dir, "package-lock.json"), "utf8");
    if (existsSync(join(repo, "node_modules")) && lock(tree) === lock(repo)) symlinkSync(join(repo, "node_modules"), join(tree, "node_modules"));
    return { label: commit.slice(0, 7), pages: buildAll(tree, join(work, "build"), views), cleanup };
  } catch (error) { cleanup(); throw error; }
}
