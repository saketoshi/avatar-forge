import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { diff } from "./pixels.mjs";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const WORD = { fail: "不合格", worse: "悪化", better: "改善", same: "変化なし", new: "比較なし", unknown: "未確認" };
const show = (metric, v) => (v === null || v === undefined ? "–" : metric.kind === "list" ? `${v.length}件` : `${Number(v.toFixed(Math.abs(v) < 10 ? 2 : 0))}${metric.unit}`);

export const word = (r) => (r.verdict === "fail" && r.known ? "不合格(前から)" : WORD[r.verdict]);
export const isBad = (r) => r.verdict === "fail" || r.verdict === "worse";
/** What this version made worse, as opposed to what was already wrong. */
export const isNew = (r) => isBad(r) && !r.known;

export function pictures(now, before) {
  return Object.keys(now ?? {}).filter((k) => !k.startsWith("会話")).map((name) => {
    if (!before?.[name]) return { name, now: now[name] };
    const { ratio, png } = diff(before[name], now[name], { picture: true });
    return { name, now: now[name], before: before[name], ratio, png };
  });
}

function table(rows) {
  const line = (r) => {
    const items = r.metric.kind === "list" ? [...(r.now ?? []).map((x) => `<li>${esc(x)}</li>`), ...(r.fixed ?? []).map((x) => `<li class="fixed">解消: ${esc(x)}</li>`)] : [];
    return `<tr class="${r.verdict}"><th scope="row">${esc(r.metric.label)}${items.length ? `<ul>${items.join("")}</ul>` : ""}</th><td>${show(r.metric, r.before)}</td><td>${show(r.metric, r.now)}</td><td><b>${word(r)}</b></td><td>${esc(r.metric.tool)}</td></tr>`;
  };
  const areas = [...new Set(rows.map((r) => r.metric.area))];
  return `<table><thead><tr><th scope="col">項目</th><th scope="col">前の版</th><th scope="col">今の版</th><th scope="col">判定</th><th scope="col">道具</th></tr></thead>${areas.map((a) => `<tbody><tr class="area"><th colspan="5" scope="rowgroup">${esc(a)}</th></tr>${rows.filter((r) => r.metric.area === a).map(line).join("")}</tbody>`).join("")}</table>`;
}

// Pictures and sound go inside the page, so that report.html can be passed on by itself.
const image = (png, alt) => `<figure><img loading="lazy" src="data:image/png;base64,${png.toString("base64")}" alt="${esc(alt)}"><figcaption>${esc(alt)}</figcaption></figure>`;

/** Writes report.html, summary.md, result.json, replies.md and the pictures into `out`. */
export function writeReport(out, { labels, characters, startedAt, environment }) {
  mkdirSync(out, { recursive: true });
  const parts = [];
  const md = [`# 自動確認: ${labels.now}${labels.before ? `(前の版 ${labels.before})` : ""}`, "", `${startedAt} / ${environment}`, ""];
  for (const c of characters) {
    const bad = c.rows.filter(isBad);
    md.push(`## ${c.name}`, "", `新しい問題 ${bad.filter(isNew).length}件、前からの問題 ${bad.filter((r) => r.known).length}件、改善 ${c.rows.filter((r) => r.verdict === "better").length}件`, "");
    for (const r of [...bad, ...c.rows.filter((x) => x.verdict === "better")]) {
      md.push(`- ${word(r)}: ${r.metric.label} ${show(r.metric, r.before)} → ${show(r.metric, r.now)}`);
      if (r.metric.kind === "list") md.push(...(r.now ?? []).map((x) => `  - ${x}`));
    }
    md.push("");
    const folder = join(out, "images", c.name);
    mkdirSync(folder, { recursive: true });
    const save = (file, png) => { writeFileSync(join(folder, file), png); return png; };
    const rows = c.pictures.map((p) => `<h4>${esc(p.name)}${p.ratio === undefined ? "" : ` <small>前の版との差 ${(p.ratio * 100).toFixed(2)}%</small>`}</h4><div class="row">${p.before ? image(save(`${p.name}_前.png`, p.before), "前の版") : ""}${image(save(`${p.name}.png`, p.now), "今の版")}${p.png && p.ratio > 0 ? image(save(`${p.name}_差分.png`, p.png), "変わった所") : ""}</div>`);
    for (const [name, png] of Object.entries(c.talkShots)) save(`${name}.png`, png);
    let heard = "";
    if (c.audio?.length) {
      if (c.recordings) cpSync(c.recordings, join(out, "audio", c.name), { recursive: true });
      const mp3 = (file) => execFileSync("ffmpeg", ["-v", "error", "-i", join(c.recordings, file), "-b:a", "48k", "-f", "mp3", "-"], { maxBuffer: 1 << 26 }).toString("base64");
      const player = (a) => (c.recordings ? `<audio controls preload="none" src="data:audio/mpeg;base64,${mp3(a.file)}"></audio>` : esc(a.file));
      heard = `<details><summary>録った声</summary><table><thead><tr><th scope="col">セリフ</th><th scope="col">聞き取り</th><th scope="col">長さ</th><th scope="col">音量</th><th scope="col">再生</th></tr></thead><tbody>${c.audio.map((a) => `<tr><td>${esc(a.text)}</td><td>${esc(a.heard ?? "未確認")}</td><td>${a.seconds.toFixed(1)}秒</td><td>${a.lufs} LUFS</td><td>${player(a)}</td></tr>`).join("")}</tbody></table></details>`;
    }
    parts.push(`<section><h2>${esc(c.name)}</h2>${table(c.rows)}${heard}<details open><summary>画面と表情</summary>${rows.join("")}</details></section>`);
  }
  // The same words to every character, side by side, for whoever scores how different they are.
  const talks = characters.filter((c) => c.talk?.length);
  if (talks.length) {
    const said = talks[0].talk.map((t) => t.said);
    const cell = (s) => String(s ?? "(返事なし)").replace(/\|/g, "\\|").replace(/\n/g, " ");
    const reply = (c, s) => c.talk.find((t) => t.said === s)?.reply;
    writeFileSync(join(out, "replies.md"), [`# 同じ台本への返事: ${labels.now}`, "", `| 入力 | ${talks.map((c) => c.name).join(" | ")} |`, `|---|${talks.map(() => "---").join("|")}|`, ...said.map((s) => `| ${s ?? "(最初のあいさつ)"} | ${talks.map((c) => cell(reply(c, s))).join(" | ")} |`), ""].join("\n"));
    parts.push(`<section><h2>同じ台本への返事</h2><table><thead><tr><th scope="col">入力</th>${talks.map((c) => `<th scope="col">${esc(c.name)}</th>`).join("")}</tr></thead><tbody>${said.map((s) => `<tr><th scope="row">${esc(s ?? "(最初のあいさつ)")}</th>${talks.map((c) => `<td>${esc(reply(c, s) ?? "(返事なし)")}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`);
  }
  const fresh = characters.flatMap((c) => c.rows.filter(isNew)).length;
  const old = characters.flatMap((c) => c.rows.filter((r) => r.known)).length;
  writeFileSync(join(out, "summary.md"), md.join("\n"));
  writeFileSync(join(out, "result.json"), JSON.stringify({ labels, startedAt, environment, characters: characters.map((c) => ({ name: c.name, rows: c.rows.map(({ metric, ...r }) => ({ id: metric.id, ...r })), pictures: c.pictures.map(({ name, ratio }) => ({ name, ratio })), talk: c.talk, audio: c.audio })) }, null, 2));
  writeFileSync(join(out, "report.html"), `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>自動確認 ${esc(labels.now)}</title><style>
:root{color-scheme:light;font:16px/1.65 system-ui,"Hiragino Sans","Noto Sans CJK JP",sans-serif;color:#1d2730}body{margin:0 auto;max-width:1100px;padding:1.5rem}h1{font-size:1.5rem;margin:0}h2{margin:2.5rem 0 .75rem}h4{margin:1.5rem 0 .5rem}
table{border-collapse:collapse;width:100%;font-size:.93rem}th,td{text-align:left;vertical-align:top;padding:.4rem .6rem;border-bottom:1px solid #d9e0e4;font-weight:400}thead th,.area th{font-weight:700}.area th{background:#f1f4f6}tbody th+td,tbody th+td+td{white-space:nowrap}
.fail b,.worse b{color:#a61b1b}.better b,.fixed{color:#14683a}.same b,.new b,.unknown b{font-weight:400;color:#56646e}ul{margin:.3rem 0;padding-left:1.2rem;font-size:.87rem;overflow-wrap:anywhere}
.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:.75rem;align-items:start}figure{margin:0}img{max-width:100%;max-height:480px;border:1px solid #d9e0e4}figcaption,small{font-size:.82rem;color:#56646e}summary{cursor:pointer;margin:1rem 0;font-weight:700}</style></head>
<body><h1>${fresh ? `新しい問題が${fresh}件あります` : "新しい問題はありません"}${old ? `(前からの問題 ${old}件)` : ""}</h1><p>今の版 ${esc(labels.now)}${labels.before ? `、前の版 ${esc(labels.before)}` : "、比較なし"}。${esc(startedAt)}、${esc(environment)}</p>${parts.join("")}</body></html>`);
  return { fresh, old };
}
