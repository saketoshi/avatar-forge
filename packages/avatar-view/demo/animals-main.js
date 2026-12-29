// One animal per fictional person: what they are like, what they know and how they talk, turned into a creature.
import { createAvatarView } from '../src/index.js';
import { mouthAt } from '../../../voice/player.mjs';
import { CAST, linesOf } from './animals-cast.js';

const $ = (id) => document.getElementById(id), stage = $('stage'), packs = new Map();
let view = null, now = null, turn = 0, ticket = 0;

const sound = new Audio();
let frame = 0;
/** Says a line in the character's recorded voice, with the mouth on the sound. Without sound the mouth moves by the text alone. */
function speak(text, feel, silent) {
  $('say').textContent = `「${text}」`;
  cancelAnimationFrame(frame); sound.pause(); view.stopSpeaking();
  view.setExpression(feel || 'relaxed', feel ? 1 : 0.6);
  const mine = view, line = voices?.[now.id]?.[linesOf(now).findIndex((l) => l.text === text)];
  if (silent || !line) { view.speak({ text }); return; }
  sound.src = line.audio;
  sound.play().then(() => {
    const step = () => { if (view !== mine || sound.paused) return; view.setViseme(mouthAt(line.mouth, sound.currentTime)); frame = requestAnimationFrame(step); };
    step();
  }).catch(() => { if (view === mine) view.speak({ text }); });
}
let voices = null;
fetch('./animals/voices.json').then((r) => r.json()).then((v) => { voices = v; }).catch(() => {});
async function show(c) {
  const mine = ++ticket; now = c; turn = 0;
  document.body.style.background = c.field;
  $('kind').textContent = c.kind; $('who').textContent = c.who; $('say').textContent = '';
  $('why').replaceChildren(...c.why.map(([k, v]) => { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = k + '　'; li.append(b, v); return li; }));
  for (const b of $('pick').children) b.setAttribute('aria-pressed', b.dataset.id === c.id);
  if (!packs.has(c.id)) { $('load').hidden = false; packs.set(c.id, fetch(`./animals/${c.id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })); }
  let pack;
  try { pack = await packs.get(c.id); } catch { packs.delete(c.id); if (mine === ticket) $('load').textContent = '読み込めませんでした。もう一度選んでください'; return; }
  if (mine !== ticket) return;
  $('load').hidden = true; sound.pause(); view?.dispose();
  const made = await createAvatarView(stage, { pack, transparent: true, name: c.kind });
  if (mine !== ticket) { made.dispose(); return; }
  view = window.view = made; speak(c.lines[0], null, true);
}
const available = CAST.filter((c) => !globalThis.ANIMALS || globalThis.ANIMALS.includes(c.id));
$('pick').append(...available.map((c) => { const b = document.createElement('button'); b.textContent = c.kind; b.dataset.id = c.id; b.onclick = () => show(c); return b; }));
$('talk').onclick = () => { if (view) speak(now.lines[turn++ % now.lines.length]); };
for (const b of document.querySelectorAll('[data-feel]')) b.onclick = () => { if (!view) return; const f = b.dataset.feel; speak(now[f], f); };
show(available[0]);
