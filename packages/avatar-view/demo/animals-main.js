// One animal per fictional person: what they are like, what they know and how they talk, turned into a creature.
import { createAvatarView } from '../src/index.js';

const CAST = [
  { id: 'tanuki', field: '#e9b872', kind: 'たぬき', who: '小麦ともえ、40代のパン屋の店長',
    lines: ['いらっしゃい。ちょうど食パンが焼けたところですよ。', 'あっ、値札が昨日のままでした。すぐ直しますね。', '生地はね、急がせると機嫌が悪くなるんです。'],
    sad: '開店の日に、食パンが六十斤も余ったんです。', surprised: 'あっ、いまタイマーが鳴った気がして。',
    why: [['性格', '人が好きで朗らか。ときどきうっかりする'], ['知識', 'パン生地と温度の話なら止まらない'], ['口ぐせ', '気づくと「あっ」と言ってから直す']] },
  { id: 'meerkat', field: '#c9cfa8', kind: 'ミーアキャット', who: '村井修、40代の市役所職員',
    lines: ['念のため、もう一度確認しますね。', 'その、間違っていたらすみません。', 'あの、番号札は大丈夫ですので、どうぞ。'],
    sad: '一文字の書き間違いに気づいて、駅まで走ったことがあります。', surprised: 'えっ、期限は今日まででしたか。',
    why: [['性格', '心配性。だから仕事は正確'], ['知識', '書類と手続き。首から下げた判子がしるし'], ['口ぐせ', '「念のため」']] },
  { id: 'bear', field: '#d98e6b', kind: 'ひぐま', who: '黒田剛、30代のラーメン店主',
    lines: ['まあ、食ってけ。', '火は、強けりゃいいってもんじゃない。', 'まだ仕込み中だが、話ぐらいは聞く。'],
    sad: '三か月、スープが決まらなかった。', surprised: 'おい、もう食ったのか。',
    why: [['性格', '無口で不器用。中身は熱い'], ['知識', 'スープと火加減。頭のタオルがしるし'], ['口ぐせ', '「まあ、食ってけ」']] },
  { id: 'owl', field: '#b9b4cc', kind: 'ふくろう', who: '水野千代、70代の元図書館司書',
    lines: ['まあ、ようこそ。お茶が冷めないうちに、どうぞ。', 'その本は、三番目の棚におりますよ。', 'ふふ、冗談ですよ。'],
    sad: '二十年過ぎて返ってきた本に、押し花が挟んでありましたの。', surprised: 'あら、もうそんな時間ですか。',
    why: [['性格', '物静かで品がある。少しいたずら好き'], ['知識', '本の置き場所をすべて覚えている'], ['口ぐせ', '真面目な顔で「冗談ですよ」']] },
];
const $ = (id) => document.getElementById(id), stage = $('stage'), packs = new Map();
let view = null, now = null, turn = 0, ticket = 0;

function speak(text, feel) {
  $('say').textContent = `「${text}」`;
  view.setExpression(feel || 'relaxed', feel ? 1 : 0.6);
  view.speak({ text });
}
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
  $('load').hidden = true; view?.dispose();
  const made = await createAvatarView(stage, { pack, transparent: true, name: c.kind });
  if (mine !== ticket) { made.dispose(); return; }
  view = window.view = made; speak(c.lines[0]);
}
const available = CAST.filter((c) => !globalThis.ANIMALS || globalThis.ANIMALS.includes(c.id));
$('pick').append(...available.map((c) => { const b = document.createElement('button'); b.textContent = c.kind; b.dataset.id = c.id; b.onclick = () => show(c); return b; }));
$('talk').onclick = () => { if (view) speak(now.lines[++turn % now.lines.length]); };
for (const b of document.querySelectorAll('[data-feel]')) b.onclick = () => { if (!view) return; const f = b.dataset.feel; speak(f === 'happy' ? now.lines[2] : now[f], f); };
show(available[0]);
