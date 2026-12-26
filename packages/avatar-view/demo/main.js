import { createAvatarView, STATES, EXPRESSION_NAMES, GESTURE_NAMES } from '../src/index.js';
import { PRESETS } from './presets.js';
import clerkPack from './packs/kansai-clerk.js';

const PACKS = { hinata: clerkPack };
let useIllust = new URLSearchParams(location.search).has('illust');

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const LABEL = {
  idle: '待機', listening: '聞く', thinking: '考える', speaking: '話す',
  neutral: 'ふつう', happy: 'うれしい', angry: '怒り', sad: '悲しい', surprised: '驚き', relaxed: 'くつろぎ', worried: '心配',
  nod: 'うなずく', shake: '首を振る', tilt: '首をかしげる', bow: 'おじぎ', wave: '手を振る', think: '考える', shrug: '肩をすくめる', cheer: '万歳',
};

let view = null;
let current = PRESETS.find((p) => p.id === q.get('c')) || PRESETS[0];
let autoTimer = 0;

function buttons(host, names, onClick, group) {
  for (const name of names) {
    const b = document.createElement('button');
    b.className = 'afv-btn';
    b.textContent = LABEL[name] || name;
    b.dataset.name = name;
    b.addEventListener('click', () => {
      if (group) for (const el of host.children) el.setAttribute('aria-pressed', String(el === b));
      onClick(name);
    });
    host.appendChild(b);
  }
}
function press(host, name) { for (const el of host.children) el.setAttribute('aria-pressed', String(el.dataset.name === name)); }

async function load(preset) {
  current = preset;
  if (view) view.dispose();
  view = await createAvatarView($('afv-figure'), {
    appearance: preset.appearance,
    personality: preset.personality,
    pack: useIllust ? PACKS[preset.id] || clerkPack : undefined,
    seed: q.has('seed') ? Number(q.get('seed')) : undefined,
    autoStart: !q.has('manual'),
    followPointer: !q.has('manual'),
  });
  view.controller.onSpeechEnd = () => { view.setState('idle'); press($('afv-states'), 'idle'); };
  window.__view = view;
  $('afv-line').value = preset.line;
  press($('afv-presets'), preset.id);
  press($('afv-states'), 'idle');
  press($('afv-exprs'), 'neutral');
}

function say(text) {
  view.setState('speaking');
  press($('afv-states'), 'speaking');
  view.speak({ text });
}

const SCRIPT = [
  { expr: 'happy', gesture: 'wave', line: (p) => p.line },
  { state: 'listening', wait: 3200 },
  { state: 'thinking', wait: 3000 },
  { expr: 'surprised', line: () => 'えっ、ほんまに？それは知らんかったわ！' },
  { expr: 'worried', gesture: 'tilt', line: () => 'うーん、それはちょっと心配やなあ。' },
  { expr: 'relaxed', gesture: 'nod', line: () => 'まあ、なんとかなるやろ。大丈夫、大丈夫。' },
  { expr: 'happy', gesture: 'cheer', line: () => 'やったー！おおきに！' },
  { expr: 'neutral', gesture: 'bow', line: () => 'ほな、またね。' },
];
function runAuto(i = 0) {
  clearTimeout(autoTimer);
  if (i >= SCRIPT.length) { view.setState('idle'); view.setExpression('neutral'); press($('afv-exprs'), 'neutral'); return; }
  const s = SCRIPT[i];
  if (s.expr) { view.setExpression(s.expr, 1); press($('afv-exprs'), s.expr); }
  if (s.gesture) view.playGesture(s.gesture);
  let wait = s.wait || 0;
  if (s.state) { view.setState(s.state); press($('afv-states'), s.state); }
  if (s.line) { const text = s.line(current); $('afv-line').value = text; say(text); wait = view.controller.lip.duration * 1000 + 900; }
  autoTimer = setTimeout(() => runAuto(i + 1), wait);
}

buttons($('afv-presets'), PRESETS.map((p) => p.id), (id) => load(PRESETS.find((p) => p.id === id)), true);
for (const el of $('afv-presets').children) el.textContent = PRESETS.find((p) => p.id === el.dataset.name).label;
buttons($('afv-states'), STATES, (s) => view.setState(s), true);
buttons($('afv-exprs'), EXPRESSION_NAMES, (e) => view.setExpression(e, 1), true);
buttons($('afv-gestures'), GESTURE_NAMES, (g) => view.playGesture(g));
$('afv-speak').addEventListener('click', () => say($('afv-line').value));
$('afv-stop').addEventListener('click', () => { clearTimeout(autoTimer); view.stopSpeaking(); view.setState('idle'); press($('afv-states'), 'idle'); });
$('afv-auto').addEventListener('click', () => runAuto(0));
setInterval(() => { if (view) $('afv-hud').textContent = `${view.stats.fps.toFixed(0)} fps / 描画 ${view.stats.lastFrameMs.toFixed(1)} ms`; }, 500);

$('afv-mode').addEventListener('click', () => { useIllust = !useIllust; $('afv-mode').setAttribute('aria-pressed', String(useIllust)); load(useIllust ? PRESETS[0] : current); });
$('afv-mode').setAttribute('aria-pressed', String(useIllust));
await load(current);
window.__presets = PRESETS;
window.__load = (id) => load(PRESETS.find((p) => p.id === id));
window.__ready = true;
if (q.has('auto')) runAuto(0);
