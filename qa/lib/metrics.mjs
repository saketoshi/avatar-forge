// What each measurement means: whether it can fail a version by itself, and how much worse counts as worse.
// Lists count their entries, so a new problem is a regression even when another one was fixed.
const list = (id, area, label, tool, gate) => ({ id, area, label, tool, kind: "list", gate });
const number = (id, area, label, tool, unit, better, slack, limit) => ({ id, area, label, tool, kind: "number", unit, better, slack, limit });

export const METRICS = [
  list("build_errors", "データ", "組み立ての失敗", "avatar-forge build", true),
  list("data_missing", "データ", "ページ内データの欠け", "独自検査", true),
  list("package_errors", "データ", "パッケージ検証", "avatar-forge validate", true),
  list("secrets", "データ", "鍵・連絡先の混入", "独自検査", true),
  list("evidence_quotes", "データ", "実在の人の根拠原文の混入", "独自検査", true),
  list("html_problems", "データ", "HTMLの文法", "html-validate", false),
  number("size_mb", "速さ", "ファイルの大きさ", "独自計測", "MB", "lower", { abs: 0.2, rel: 0.15 }),
  number("ready_ms", "速さ", "最初のあいさつまで", "Playwright", "ms", "lower", { abs: 150, rel: 0.3 }, 3000),
  number("blocking_ms", "速さ", "起動時に固まる時間", "Playwright", "ms", "lower", { abs: 100, rel: 0.3 }),
  number("fps_idle", "速さ", "待機中のfps", "Playwright", "fps", "higher", { abs: 5, rel: 0.1 }, 24),
  number("fps_speaking", "速さ", "発話中のfps", "Playwright", "fps", "higher", { abs: 5, rel: 0.1 }, 24),
  number("heap_mb", "速さ", "JavaScriptのメモリ", "Playwright", "MB", "lower", { abs: 5, rel: 0.3 }),
  number("lcp_ms", "速さ", "主な内容が出るまで(低速スマホ想定)", "Lighthouse", "ms", "lower", { abs: 500, rel: 0.15 }),
  number("lh_performance", "速さ", "表示速度の点", "Lighthouse", "点", "higher", { abs: 7, rel: 0 }),
  number("cls", "速さ", "表示のずれ", "Lighthouse", "", "lower", { abs: 0.02, rel: 0 }, 0.1),
  number("reply_ms", "操作", "返事が出るまで", "Playwright", "ms", "lower", { abs: 150, rel: 0.3 }),
  list("behaviour_failures", "操作", "操作テストの失敗", "Playwright", true),
  list("console_errors", "操作", "コンソールのエラー", "Playwright", true),
  list("outside_requests", "操作", "許可前の外部通信", "Playwright", true),
  number("repeated_replies", "操作", "台本中の同じ返事", "Playwright", "件", "lower", { abs: 0, rel: 0 }),
  list("layout_problems", "見た目", "画面5種の崩れ", "Playwright", true),
  number("avatar_drawn", "見た目", "アバターが描かれた面積", "pixelmatch", "%", "higher", { abs: 25, rel: 0 }, 3),
  list("same_faces", "見た目", "見分けのつかない表情", "pixelmatch", false),
  number("faces_seen", "見た目", "会話で出せた表情の種類", "Playwright", "種", "higher", { abs: 0, rel: 0 }),
  number("least_face_change", "見た目", "最も近い表情どうしの差", "pixelmatch", "%", "higher", { abs: 0.1, rel: 0.3 }),
  number("idle_moving", "動き", "待機中に動いている割合", "pixelmatch", "%", "higher", { abs: 20, rel: 0 }, 5),
  number("speaking_moving", "動き", "発話中に動いている割合", "pixelmatch", "%", "higher", { abs: 20, rel: 0 }, 30),
  number("reduced_amount", "動き", "「動きを減らす」設定で残る動き(通常を100として)", "pixelmatch", "%", "lower", { abs: 20, rel: 0 }),
  list("a11y_serious", "使いやすさ", "重大なアクセシビリティ違反", "axe-core", true),
  list("a11y_minor", "使いやすさ", "軽いアクセシビリティ違反", "axe-core", false),
  number("lh_accessibility", "使いやすさ", "アクセシビリティの点", "Lighthouse", "点", "higher", { abs: 0, rel: 0 }),
  number("lh_best_practices", "使いやすさ", "基本の作法の点", "Lighthouse", "点", "higher", { abs: 0, rel: 0 }),
  list("voice_failures", "声", "声が出ない", "Playwright", true),
  number("voice_ready_ms", "声", "声の準備", "Playwright", "ms", "lower", { abs: 500, rel: 0.3 }),
  number("voice_first_ms", "声", "送ってから声が出るまで", "Playwright", "ms", "lower", { abs: 200, rel: 0.25 }),
  list("audio_problems", "声", "音声ファイルの問題", "ffmpeg", true),
  number("audio_misread", "声", "聞き取りの誤り率", "chibi-asr", "%", "lower", { abs: 3, rel: 0.1 }),
  list("tool_failures", "検査", "動かなかった検査", "この仕組み", true),
];

const missing = (v) => v === null || v === undefined || Number.isNaN(v);

/**
 * verdict: fail (bad by itself), worse, better, same, new (nothing to compare with), unknown (not measured).
 * A problem the old version already had still fails; `known` says so, to tell it apart from a new one.
 */
export function judge(metric, now, before) {
  if (missing(now)) return { verdict: "unknown", known: false };
  if (metric.kind === "list") {
    const added = missing(before) ? now : now.filter((x) => !before.includes(x));
    const fixed = missing(before) ? [] : before.filter((x) => !now.includes(x));
    if (metric.gate && now.length) return { verdict: "fail", known: !missing(before) && !added.length, added, fixed };
    if (missing(before)) return { verdict: "new", known: false, added, fixed };
    return { verdict: added.length ? "worse" : fixed.length ? "better" : "same", known: false, added, fixed };
  }
  const sign = metric.better === "higher" ? 1 : -1;
  const breaks = (v) => metric.limit !== undefined && sign * (v - metric.limit) < 0;
  if (breaks(now)) return { verdict: "fail", known: !missing(before) && breaks(before) };
  if (missing(before)) return { verdict: "new", known: false };
  const change = sign * (now - before);
  const slack = Math.max(metric.slack.abs, Math.abs(before) * metric.slack.rel);
  return { verdict: change < -slack ? "worse" : change > slack ? "better" : "same", known: false };
}

/** One row per metric that was measured in either version. */
export const compare = (now, before) => METRICS.filter((m) => !missing(now?.[m.id]) || !missing(before?.[m.id])).map((metric) => ({ metric, now: now?.[metric.id] ?? null, before: before?.[metric.id] ?? null, ...judge(metric, now?.[metric.id], before?.[metric.id]) }));
