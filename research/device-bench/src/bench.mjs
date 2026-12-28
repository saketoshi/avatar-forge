// The page: asks, measures one look after another, and reports.
import { createVoice } from "../../../voice/player.mjs";
import { journal, send, shared } from "./journal.mjs";
import { LOOKS } from "./looks/index.mjs";
import { loadBytes, loadJson, received } from "./looks/files.mjs";
import { endedHow, FrameMeter, shownFps, TARGETS, verdict, VoiceMeter } from "./metrics.mjs";
import { language, t } from "./strings.mjs";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children); return n; };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const query = new URLSearchParams(location.search);
const SHORT = Number(query.get("seconds")) || 60, LONG = Number(query.get("seconds")) || TARGETS.longSeconds;
const BEST_FIRST = ["splatsLight", "splatsLight2", "splats", "photo", "model3d", "drawing"]; // the look offered for the long run: the most lifelike that met the targets

// Lines are always made on the spot, as answers of an AI would be. Every third is cut off.
const LINES = [
  ["こんにちは。今日も来てくれて、うれしいです。", "happy"],
  ["そうでしたか。それは大変でしたね。無理をせず、できるところから始めましょう。", "worried"],
  ["今日の予定を、いっしょに確認しましょう。午前中は買い物に行って、午後は友だちと会うんでしたね。", "neutral"],
  ["いいですね。", "happy"],
  ["昨日は夜の11時まで起きていたんですね。眠れないときは、部屋を暗くして、静かな音楽を聞くのもいいですよ。", "worried"],
  ["その話、もう少し聞かせてください。どんなところが面白かったですか?", "happy"],
];

let looks = {}, run = null, stopping = false, meter = null, phase = "idle", state = "running";

// --- the device ---

const nextFrame = () => new Promise(requestAnimationFrame);
async function screenRate(ms = 1500) {
  const m = new FrameMeter(), until = performance.now() + ms;
  while (performance.now() < until) m.tick(await nextFrame());
  return m.summary().fps;
}
const SLOW_SCREEN = 35; // frames a second; Low Power Mode gives 30
/** Measures the screen alone. While it is slow, waits for the person to turn Low Power Mode off or to go on regardless. */
async function awaitFullRate() {
  for (;;) {
    $("doing").textContent = t.baseline;
    const fps = await screenRate();
    if (stopping || fps >= SLOW_SCREEN) return fps;
    $("doing").textContent = "";
    notice(t.lowFirst);
    const asked = ["recheck", "anyway", "stop"];
    for (const id of asked) $(id).hidden = false;
    const chosen = await new Promise((resolve) => { for (const id of asked) $(id).addEventListener("click", () => resolve(id), { once: true }); });
    for (const id of ["recheck", "anyway"]) $(id).hidden = true;
    notice("");
    if (chosen !== "recheck") return fps;
  }
}
function describe() {
  const gl = document.createElement("canvas").getContext("webgl2");
  const names = gl?.getExtension("WEBGL_debug_renderer_info");
  const about = {
    agent: navigator.userAgent, screen: [screen.width, screen.height], pixelRatio: devicePixelRatio, viewport: [innerWidth, innerHeight], cores: navigator.hardwareConcurrency ?? null,
    webgl2: Boolean(gl), gpu: gl?.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? null, webgpu: "gpu" in navigator, framed: self !== top, language: navigator.language,
  };
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return about;
}
let lock = null;
async function keepScreenOn() {
  try { lock = await navigator.wakeLock.request("screen"); return true; } catch { return false; }
}

// --- the voice ---

let worker = null;
const voiceMeter = { now: new VoiceMeter() };
function createWorker() {
  worker = new Worker(new URL("voice-worker.js", document.baseURI));
  const post = worker.postMessage.bind(worker);
  worker.postMessage = (message, ...rest) => { if (message.type === "speak") voiceMeter.now.asked(message.id, performance.now()); post(message, ...rest); };
  worker.addEventListener("message", ({ data }) => voiceMeter.now.made(data, performance.now()));
  return worker;
}
const voiceMemory = () => new Promise((resolve) => {
  if (!worker) return resolve(null);
  const take = ({ data }) => { if (data.type === "bench-memory") { worker.removeEventListener("message", take); clearTimeout(late); resolve(data.bytes); } };
  const late = setTimeout(() => { worker.removeEventListener("message", take); resolve(null); }, 3000);
  worker.addEventListener("message", take);
  worker.postMessage({ type: "bench-memory" });
});

const loudness = (analyser, samples) => { analyser.getFloatTimeDomainData(samples); return samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0); };
/** Stops in the middle of a sound and waits until nothing is left of it. Null when no sound came to stop. */
async function timeStop(voice, analyser) {
  const samples = new Float32Array(analyser.fftSize);
  for (let i = 0; loudness(analyser, samples) < 0.03; i++) { if (i > 200) return null; await wait(5); }
  const from = performance.now();
  voice.stop();
  while (loudness(analyser, samples) > 0.003) { if (performance.now() - from > 3000) break; await wait(2); }
  return performance.now() - from + (analyser.context.outputLatency || 0) * 1000;
}

async function talk(view, voice, seconds) {
  let n = 0;
  while (!stopping && meter.ms < seconds * 1000) {
    if (document.hidden) { await wait(200); continue; }
    const [text, mood] = LINES[n % LINES.length];
    const m = voiceMeter.now, asked = performance.now();
    view.setState("thinking");
    let sound = null;
    try {
      sound = await Promise.race([voice.speak(text, { expression: mood, intensity: 0.7, live: true }), wait(15000).then(() => { throw new Error("no sound within 15 s"); })]);
    } catch (error) { voice.stop(); m.errors.push(String(error?.message ?? error)); await wait(500); }
    if (sound) {
      m.firstSound.push(performance.now() - asked + (sound.analyser.context.outputLatency || 0) * 1000);
      phase = "talking";
      view.setState("speaking"); view.setExpression(mood, 0.7);
      if (n % 2 === 0) view.playGesture("nod");
      view.speak({ text, analyser: sound.analyser, durationMs: sound.durationMs });
      if (n % 3 === 1) {
        await Promise.race([wait(900), sound.done]);
        const hidden = run.timesHidden, ms = await timeStop(voice, sound.analyser);
        if (ms !== null && run.timesHidden === hidden) m.stops.push(ms); // out of sight, the phone holds the page up
      } else await sound.done;
      view.stopSpeaking(); view.setState("idle");
      phase = "idle";
    }
    n += 1;
    await wait(1200);
  }
  voice.stop();
}

// --- one look ---

async function measure(id, seconds, voice) {
  const stage = { look: id, planned: seconds, outcome: "running" };
  run.stages.push(stage);
  save();
  const box = $("figure"), before = received.bytes, started = performance.now();
  const lost = () => { stage.contextLost = true; };
  box.addEventListener("webglcontextlost", lost, true);
  box.replaceChildren();
  $("doing").textContent = t.loading;
  $("tag").textContent = `${t.looks[id]}${looks[id].photoreal ? `  ${t.fictional}` : ""}`;
  let view = null, off = null, beat = 0, raf = 0;
  try {
    view = await (await LOOKS[id]()).create(box, looks[id]);
    await nextFrame();
    stage.readyMs = Math.round(performance.now() - started);
    stage.fileBytes = received.bytes - before;
    const canvas = box.querySelector("canvas");
    if (canvas) stage.canvas = [canvas.width, canvas.height];
    off = voice?.on("viseme", (v) => view.setViseme(v));
    voiceMeter.now = new VoiceMeter();
    meter = new FrameMeter();
    phase = "idle";
    await wait(300); // the work of loading is not counted
    const drawn = view.draws();
    const note = () => { stage.frames = meter.summary(); stage.drawn = view.draws() - drawn; stage.voice = voice ? voiceMeter.now.summary() : null; Object.assign(stage, { notes: view.notes() }); };
    let shown = 0;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      meter.tick(now, phase);
      if (now - shown < 500) return;
      shown = now;
      $("rate").textContent = String(meter.seconds.at(-2) ?? "…");
      $("doing").textContent = t.left(Math.max(0, Math.ceil(seconds - meter.ms / 1000)));
      $("bar").style.width = `${Math.min(100, meter.ms / seconds / 10)}%`;
    };
    raf = requestAnimationFrame(frame);
    beat = setInterval(() => { note(); save(); }, 2000);
    const rest = Math.min(5, seconds / 4) * 1000;
    while (!stopping && meter.ms < rest) await wait(100);
    if (voice) await talk(view, voice, seconds);
    else while (!stopping && meter.ms < seconds * 1000) { view.setExpression(LINES[Math.floor(meter.ms / 5000) % LINES.length][1], 0.7); await wait(200); }
    note();
    const memory = await voiceMemory();
    if (memory) stage.voiceMemoryBytes = memory;
    stage.outcome = stopping ? "stopped" : stage.contextLost ? "failed" : "done";
    if (stage.outcome === "done" && !stage.drawn) throw new Error("nothing was drawn");
  } catch (error) {
    console.error(error);
    stage.outcome = "failed";
    stage.error = String(error?.message ?? error).slice(0, 300);
  } finally {
    cancelAnimationFrame(raf); clearInterval(beat); off?.();
    meter = null;
    box.removeEventListener("webglcontextlost", lost, true); // taking a view down loses its context on purpose
    try { view?.dispose(); } catch (error) { console.warn(error); }
    box.replaceChildren();
    save(); send(run);
  }
}

// --- a run ---

let sentAt = 0;
function save() {
  run.state = state; run.at = new Date().toISOString();
  journal.write(run);
  if (performance.now() - sentAt > 20000) { sentAt = performance.now(); send(run); }
}
const show = (name) => { for (const id of ["ask", "measure", "report"]) $(id).hidden = id !== name; scrollTo(0, 0); };
const notice = (text) => { $("notice").textContent = text; $("notice").hidden = !text; };

/** Called from a tap, before anything is awaited: a phone gives sound only then. */
async function start(ids, seconds, kind, earlier = null) {
  if (navigator.audioSession) try { navigator.audioSession.type = "playback"; } catch { /* the ringer switch then silences the voice */ }
  const voice = createVoice(looks.voice, { models: async () => { const [tts, yomi, english] = await Promise.all(["tts", "yomi", "english"].map((n) => loadBytes(`voice-${n}.json`))); return { tts, yomi, english }; }, createWorker });
  const began = performance.now();
  const prepared = voice.prepare().then(() => performance.now() - began);
  prepared.catch(() => {}); // looked at below
  stopping = false; state = document.hidden ? "hidden" : "running";
  notice("");
  show("measure");
  $("rate").textContent = "…"; $("bar").style.width = "0"; $("tag").textContent = ""; $("count").textContent = "";
  run = earlier ?? { id: `${new Date().toISOString().slice(0, 19).replace(/[^0-9]/g, "")}-${Math.random().toString(36).slice(2, 6)}`, version: 1, kind, targets: TARGETS, model: $("model").value.trim(), device: describe(), started: new Date().toISOString(), planned: ids, stages: [] };
  run.finished = false;
  $("doing").textContent = t.baseline;
  save(); send(run);
  run.screenOn = await keepScreenOn();
  let speaks = null;
  $("doing").textContent = t.voiceLoading;
  try { run.voiceReadyMs = Math.round(await prepared); speaks = voice; delete run.voiceError; } catch (error) { console.error(error); run.voiceError = String(error?.message ?? error); }
  run.screenFps = await awaitFullRate();
  notice([run.screenFps < SLOW_SCREEN && t.low, !run.screenOn && t.asleep].filter(Boolean).join(" "));
  for (const [i, id] of ids.entries()) {
    if (stopping) break;
    $("count").textContent = ids.length > 1 ? t.of(i + 1, ids.length) : "";
    await measure(id, seconds, speaks);
  }
  voice.close(); worker = null;
  lock?.release().catch(() => {}); lock = null;
  state = "finished"; run.finished = !stopping;
  save();
  report(run, await send(run));
}

// --- the report ---

const seconds = (ms) => (ms / 1000).toFixed(1);
const met = (stage) => { const v = verdict(stage); return Object.values(v).every((x) => x === true); };
function card(stage) {
  const v = verdict(stage), f = stage.frames, s = stage.voice;
  const row = (key, value, ok, target = t.targets[key]) => el("div", { className: ok === true ? "ok" : ok === false ? "bad" : "" }, el("dt", { textContent: t.rows[key] }), el("dd", {}, el("b", { textContent: value ?? t.none }), ...(target ? [el("small", { textContent: target })] : [])));
  return el("section", {}, el("h2", { textContent: t.looks[stage.look] }), ...(stage.outcome === "failed" ? [el("p", { textContent: `${t.failed}: ${stage.error ?? "WebGL context lost"}` })] : []), el("dl", {},
    row("survived", v.survived === null ? null : `${v.survived ? t.yes : t.no}${f ? ` (${Math.round(f.seconds)} ${t.second})` : ""}`, v.survived),
    row("fps", shownFps(stage) === null ? null : String(Math.round(shownFps(stage))), v.fps, f?.slowSecondFps != null ? t.worst(t.targets.fps, f.slowSecondFps) : t.targets.fps),
    row("firstSound", s?.firstSoundWorstMs != null ? `${seconds(s.firstSoundWorstMs)} ${t.second}` : null, v.firstSound),
    row("stop", s?.stopWorstMs != null ? `${(s.stopWorstMs / 1000).toFixed(2)} ${t.second}` : null, v.stop),
    row("load", stage.readyMs != null ? `${seconds(stage.readyMs)} ${t.second}` : null, null),
    row("memory", stage.voiceMemoryBytes ? `${Math.round(stage.voiceMemoryBytes / 1048576)} MB` : null, null)));
}
function report(done, kept) {
  run = done;
  const dead = done.stages.findLast((s) => s.outcome === "died"), good = done.stages.filter(met);
  $("result").textContent = dead ? t.died(t.looks[dead.look], Math.round(dead.frames?.seconds ?? 0))
    : !done.finished ? t.resultStopped : good.length === done.stages.length ? t.resultAll : good.length ? t.resultSome(good.map((s) => t.looks[s.look]).join(language === "ja" ? "、" : ", ")) : t.resultNone;
  $("why").textContent = [dead && t.diedNote, done.endedInBackground && t.background, done.voiceError && t.silent, done.screenFps < SLOW_SCREEN && t.low].filter(Boolean).join(" ");
  $("kept").textContent = kept === null ? "" : kept ? t.saved : t.notSaved; // null: not known yet
  $("cards").replaceChildren(...done.stages.map(card));
  $("raw").value = JSON.stringify(done, null, 1);
  const rest = done.planned.filter((id) => looks[id] && !done.stages.some((s) => s.look === id && s.outcome !== "stopped"));
  $("resume").hidden = !rest.length;
  $("resume").onclick = () => { done.stages = done.stages.filter((s) => !rest.includes(s.look)); start(rest, done.kind === "long" ? LONG : SHORT, done.kind, done); };
  const best = BEST_FIRST.find((id) => good.some((s) => s.look === id));
  if (best) $("look").value = best;
  show("report");
}

/** A run that never came to its end: finds out how it ended, and says so. */
function pickUp() {
  const old = journal.read();
  if (!old?.stages) return;
  $("model").value = old.model ?? "";
  const how = endedHow(old.state);
  if (!how) return;
  const last = old.stages.at(-1);
  if (last?.outcome === "running") last.outcome = how === "died" ? "died" : "stopped";
  else if (how === "died") old.diedBetweenLooks = true;
  old.endedInBackground = how === "closed-in-background";
  old.state = "finished"; old.finished = false;
  journal.write(old);
  if (old.stages.length) report(old, null);
  send(old).then((kept) => { $("kept").textContent = kept ? t.saved : t.notSaved; });
}

document.addEventListener("visibilitychange", () => {
  if (state === "finished" || !run) return;
  meter?.pause();
  state = document.hidden ? "hidden" : "running";
  if (document.hidden) run.timesHidden = (run.timesHidden ?? 0) + 1; else keepScreenOn();
  save();
});
addEventListener("pagehide", () => { if (run && state !== "finished") { state = "closed"; save(); } });
addEventListener("error", (e) => { if (run) { (run.errors ??= []).length < 10 && run.errors.push(String(e.message)); } });

document.documentElement.lang = language;
for (const node of document.querySelectorAll("[data-t]")) node.textContent = t[node.dataset.t];
$("model").placeholder = t.modelHint;
$("before").replaceChildren(...t.before.map((text) => el("li", { textContent: text })));

looks = await loadJson("looks.json");
const ids = Object.keys(LOOKS).filter((id) => looks[id] && (!query.has("looks") || query.get("looks").split(",").includes(id)));
$("look").replaceChildren(...ids.map((id) => el("option", { value: id, textContent: t.looks[id] })));
$("short").textContent = t.short(ids.length, Math.ceil((ids.length * (SHORT + 8)) / 60));
$("look").value = BEST_FIRST.find((id) => ids.includes(id));
$("short").onclick = () => start(ids, SHORT, "short");
$("long").onclick = () => start([$("look").value], LONG, "long");
$("stop").onclick = () => { stopping = true; };
$("again").onclick = () => show("ask");
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("raw").value); $("copy").textContent = t.copied; } catch { $("copy").textContent = t.copyFailed; $("numbers").open = true; $("raw").select(); }
};
state = "finished"; // until a run starts
pickUp();
for (const id of ["short", "long"]) $(id).disabled = false;
