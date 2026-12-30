// Fictional people from the examples and what makes each of them recognisable. The page and animals-voice.mjs read this.
const ring = (r, n = 12) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 6.2832) * r, Math.sin(i / n * 6.2832) * r, 0].map((v) => Math.round(v * 1000) / 1000));

export const CAST = [
  { id: 'tanuki', wear: [{ name: '水色のスカーフ', parts: [{ shape: 'wrap', on: 'neck', r: 0.028, flat: 2.4, color: '#a9c9ea' }, { shape: 'plate', on: 'neck', hug: true, points: [[-0.34, -0.02], [0.34, -0.02], [0.02, -0.46]], depth: 0.03, color: '#a9c9ea' }] }],
    voice: { voice_id: 'yoshi', speed: 1.0, dialect: 'standard', delivery: { pause: 1 } }, field: '#e9b872', kind: 'たぬき', who: '小麦ともえ、40代のパン屋の店長',
    lines: ['いらっしゃい。ちょうど食パンが焼けたところですよ。', 'あっ、値札が昨日のままでした。すぐ直しますね。', '生地はね、急がせると機嫌が悪くなるんです。'],
    happy: '焼きたての匂い、いいでしょう。', sad: '開店の日に、食パンが六十斤も余ったんです。', surprised: 'あっ、いまタイマーが鳴った気がして。',
    why: [['性格', '人が好きで朗らか。ときどきうっかりする'], ['知識', 'パン生地と温度の話なら止まらない'], ['口ぐせ', '気づくと「あっ」と言ってから直す']] },
  { id: 'meerkat', wear: [{ name: '首から下げた判子', parts: [{ shape: 'wrap', on: 'neck', at: [0, -0.02, 0], r: 0.012, flat: 1, slope: 0.6, color: '#a5773f' }, { shape: 'lathe', on: 'chest', at: [0, -0.24, 0.07], round: true, profile: [[0, 0], [0.09, 0], [0.095, 0.05], [0.06, 0.11], [0.065, 0.17], [0.045, 0.21], [0, 0.22]], color: '#c08a4c', weave: 'wood' }] }],
    voice: { voice_id: 'kazuo', speed: 1.02, dialect: 'standard', delivery: { pause: 1.1 } }, field: '#c9cfa8', kind: 'ミーアキャット', who: '村井修、40代の市役所職員',
    lines: ['念のため、もう一度確認しますね。', 'その、間違っていたらすみません。', 'あの、番号札は大丈夫ですので、どうぞ。'],
    happy: '全部、合っていました。よかったです。', sad: '一文字の書き間違いに気づいて、駅まで走ったことがあります。', surprised: 'えっ、期限は今日まででしたか。',
    why: [['性格', '心配性。だから仕事は正確'], ['知識', '書類と手続き。首から下げた判子がしるし'], ['口ぐせ', '「念のため」']] },
  { id: 'bear', wear: [{ name: 'タオルのはちまき', parts: [{ shape: 'wrap', on: 'brow', r: 0.045, flat: 1.5, slope: -0.15, color: '#f1efe8', weave: 'fluff' }, { shape: 'ball', on: 'brow', at: [0.16, 0.03, 0.03], size: [0.15, 0.15, 0.12], color: '#f1efe8', weave: 'fluff' }, { shape: 'tube', on: 'brow', at: [0.17, 0.05, 0.04], points: [[0, 0, 0], [0.09, 0.09, 0.02], [0.14, 0.2, 0]], r: 0.04, color: '#e6e3da', weave: 'fluff' }, { shape: 'tube', on: 'brow', at: [0.15, 0.05, 0.04], points: [[0, 0, 0], [-0.05, 0.1, 0.02], [-0.03, 0.21, 0]], r: 0.04, color: '#f1efe8', weave: 'fluff' }] }],
    voice: { voice_id: 'genzo', speed: 0.95, dialect: 'standard', delivery: { pause: 1.2 } }, field: '#d98e6b', kind: 'ひぐま', who: '黒田剛、30代のラーメン店主',
    lines: ['まあ、食ってけ。', '火は、強けりゃいいってもんじゃない。', 'まだ仕込み中だが、話ぐらいは聞く。'],
    happy: 'うまいか。なら、いい。', sad: '三か月、スープが決まらなかった。', surprised: 'おい、もう食ったのか。',
    why: [['性格', '無口で不器用。中身は熱い'], ['知識', 'スープと火加減。タオルのはちまきがしるし'], ['口ぐせ', '「まあ、食ってけ」']] },
  { id: 'owl', wear: [{ name: '編んだ肩かけ', parts: [{ shape: 'cloth', on: 'chest', from: 0.52, to: 1, open: 0.05, thick: 0.05, color: '#a996cf', weave: 'knit' }, { shape: 'wrap', on: 'neck', at: [0, 0.02, 0], r: 0.05, flat: 1.7, color: '#a996cf', weave: 'knit' }] }, { name: '丸めがね', parts: [{ shape: 'tube', on: 'eyeL', mirror: true, at: [0, 0, 0.05], points: ring(0.145), closed: true, hug: true, r: 0.009, color: '#8c6a35', weave: 'metal' }, { shape: 'tube', on: 'eyes', at: [0, 0.03, 0.03], points: [[-0.08, 0, 0], [0, 0.025, 0.02], [0.08, 0, 0]], hug: true, r: 0.009, color: '#8c6a35', weave: 'metal' }] }],
    voice: { voice_id: 'aya', speed: 0.95, dialect: 'standard', delivery: { pause: 1.2 } }, field: '#b9b4cc', kind: 'ふくろう', who: '水野千代、70代の元図書館司書',
    lines: ['まあ、ようこそ。お茶が冷めないうちに、どうぞ。', 'その本は、三番目の棚におりますよ。', 'ふふ、冗談ですよ。'],
    happy: 'お話しできて、うれしいこと。', sad: '二十年過ぎて返ってきた本に、押し花が挟んでありましたの。', surprised: 'あら、もうそんな時間ですか。',
    why: [['性格', '物静かで品がある。少しいたずら好き'], ['知識', '本の置き場所をすべて覚えている。肩かけは書庫の冷えよけ'], ['口ぐせ', '真面目な顔で「冗談ですよ」']] },
];

export const linesOf = (c) => [...c.lines.map((text) => ({ text, feel: 'relaxed' })), ...['happy', 'sad', 'surprised'].map((feel) => ({ text: c[feel], feel }))];
