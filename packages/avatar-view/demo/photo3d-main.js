// Demo page for the photo-3D renderer: one photo-like fictional person, driven by the same controller as the other looks.
import { createAvatarView } from '../src/index.js';
import pack from './packs/misaki.photo3d.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const stage = $('p3-stage');
const personality = [{ id: 'E', tendency: 'mixed' }, { id: 'A', tendency: 'somewhat_high' }, { id: 'N', tendency: 'somewhat_low' }];
let framing = q.get('framing') === 'face' ? 'face' : 'bust';

const view = await createAvatarView(stage, {
  name: '美咲', pack, personality, framing,
  seed: q.has('seed') ? Number(q.get('seed')) : undefined,
  autoStart: !q.has('manual'), followPointer: !q.has('manual'), preserveDrawingBuffer: q.has('manual'),
});
view.controller.onSpeechEnd = () => view.setState('idle');

function row(host, items, onClick, group) {
  for (const [name, label] of items) {
    const b = document.createElement('button');
    b.textContent = label; b.dataset.name = name;
    if (group) b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { if (group) for (const el of host.querySelectorAll('button')) el.setAttribute('aria-pressed', String(el === b)); onClick(name); });
    host.appendChild(b);
  }
}
const press = (host, name) => { for (const el of host.querySelectorAll('button')) el.setAttribute('aria-pressed', String(el.dataset.name === name)); };
function say(text) { view.setState('speaking'); return view.speak({ text }); }

row($('p3-exprs'), [['neutral', 'ふつう'], ['happy', 'うれしい'], ['sad', '真剣'], ['relaxed', 'くつろぎ']], (e) => view.setExpression(e, 1), true);
row($('p3-moves'), [['nod', 'うなずく'], ['tilt', '首をかしげる'], ['shake', '首を振る'], ['listening', '聞く'], ['thinking', '考える']], (m) => { if (m === 'listening' || m === 'thinking') view.setState(m); else view.playGesture(m); });
row($('p3-frames'), [['bust', '上半身'], ['face', '顔のアップ']], (f) => { framing = f; view.renderer.setFraming(f === 'face' ? { zoom: 2.1, faceY: 0.47 } : { zoom: 1, faceY: 0.36 }); }, true);
press($('p3-exprs'), 'neutral'); press($('p3-frames'), framing);
$('p3-speak').addEventListener('click', () => say($('p3-line').value));

const SCRIPT = [
  { expr: 'happy', gesture: 'nod', line: 'こんにちは。今日はどんなご用件ですか？' },
  { state: 'listening', wait: 2200 },
  { expr: 'sad', gesture: 'tilt', line: 'そうでしたか。それは少し心配ですね。' },
  { expr: 'relaxed', gesture: 'nod', line: 'でも、きっと大丈夫ですよ。' },
  { expr: 'happy', line: 'お話しできてよかったです。ありがとうございます。' },
  { expr: 'neutral', wait: 600 },
];
let timer = 0;
function auto(i = 0) {
  clearTimeout(timer);
  if (i >= SCRIPT.length) { view.setState('idle'); view.setExpression('neutral'); press($('p3-exprs'), 'neutral'); return; }
  const s = SCRIPT[i];
  if (s.expr) { view.setExpression(s.expr, 1); press($('p3-exprs'), s.expr); }
  if (s.gesture) view.playGesture(s.gesture);
  if (s.state) view.setState(s.state);
  let wait = s.wait || 0;
  if (s.line) { $('p3-line').value = s.line; say(s.line); wait = view.controller.lip.duration * 1000 + 700; }
  timer = setTimeout(() => auto(i + 1), wait);
}
$('p3-auto').addEventListener('click', () => auto(0));
window.__view = view; window.__script = SCRIPT; window.__say = say; window.__ready = true;
if (q.has('auto')) auto(0);
