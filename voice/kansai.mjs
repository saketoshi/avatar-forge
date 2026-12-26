// Pitch accent of the Kansai (Keihan) type for Open JTalk's words, which carry the Tokyo accent.
//
// A word is a string of H and L, one per mora; "!" after it marks a fall right after its last mora (雨 LH!). A word that
// starts high keeps high until its fall; one that starts low stays low until one high mora. The patterns of the words in
// WORDS and the rules for particles, verbs and adjectives follow Wikibooks 「京阪式アクセント（基礎）」. For words that are not in
// WORDS the Tokyo accent is mapped by rule, which is right for the regular correspondences and a guess for the rest.
// Real speakers differ by region and age; this is a stage dialect, not a record of one place.

const table = (text) => new Map(text.trim().split(/\s+/).map((entry) => entry.split(":")).flatMap(([pattern, words]) => words.split(",").map((w) => [w, pattern])));

const WORDS = table(`
LH:今日,お茶,空,海,夜,今,声,手,目,何,いつ,なぜ,もう,二,よう,秋,春,影,船,糸,箸,肩,種,松,傘,今年
LH!:雨,朝,ここ,そこ,猿,窓,婿,鮎
HL:人,店,みせ,花,山,川,犬,猫,肉,昼,家,本,駅,音,一,石,紙,歌,橋,冬,夏,村,町,色,足,耳,池,旗,月,時,靴,腕,服
HH:水,口,誰,だれ,どこ,これ,それ,あれ,どれ,三,うち,風,鳥,酒,牛,顔,鼻,飴,庭,道,端,虫,星,箱,ほな,まあ
HHH:なんで,明日,魚,電話,仕事,車,名前,体,気持ち,机,煙,着物,桜,形,子供,子ども,ほんま,ほんで,まいど,みんな,皆
LLH:私,自分,うさぎ,兎,ネズミ,あっち,こっち,どっち,そっち
HLL:昨日,ご飯,時間,頭,心,全部,命,涙,姿,めっちゃ,なんぼ,せやな,せやで,せやろ,すぐ
LHL:卵,少し,あそこ,ちょっと,お客
HHHH:友達,友だち,そんなん,こんなん,あんなん,おっちゃん,おばちゃん,ほんなら,お客さん
HHHL:朝顔
LLLH:学校,大阪,京都
HLLL:先生,いちばん,一番,店長,ひなた
LLHL:おおきに
HHHLLL:なんでやねん
HHHLL:晩ご飯,晩ごはん,いらっしゃい
HLLLX:せやけど,せやから,せやねん
`.replace("HLLLX", "HLLL"));

// Verbs by their dictionary form: true for one that starts high (行く HH), false for one that starts low (見る LH).
const HIGH_VERBS = new Set("行く,いく,いう,おもう,きく,しる,つかう,かう,おく,買う,言う,する,帰る,思う,聞く,話す,知る,分かる,わかる,いる,居る,休む,寝る,笑う,泣く,走る,使う,売る,着る,貸す,借りる,置く,押す,乗る,呼ぶ,遊ぶ,運ぶ,洗う,歌う,変わる,変える,止まる,上がる,上げる,あげる,くれる,もらう,やる,入れる,忘れる,教える,始める,終わる,違う,ちゃう,探す,渡す,選ぶ,並ぶ,困る,回る,頼む,はる".split(","));
const LOW_VERBS = new Set("来る,みる,たべる,のむ,もつ,つくる,有る,くる,見る,食べる,飲む,書く,ある,出る,入る,待つ,起きる,歩く,作る,読む,持つ,立つ,取る,切る,会う,勝つ,打つ,降る,飼う,できる,出来る,見せる,見える,落ちる,晴れる,逃げる,隠す,泳ぐ".split(","));

const PARTICLES = { は: "H", が: "H", を: "H", に: "H", へ: "H", と: "H", で: "H", の: "H", も: "L", か: "L", や: "L", から: "HL", まで: "HL", より: "HL", だけ: "HH", くらい: "HLL", ぐらい: "HLL", でも: "LL", って: "HH", て: "H" };

const flat = (n) => "H".repeat(n);
/** High from the start, falling after mora `k`. */
const high = (n, k = n) => "H".repeat(Math.min(k, n)) + "L".repeat(Math.max(n - k, 0));
/** Low from the start, with only mora `k` high. */
const low = (n, k = n) => "L".repeat(k - 1) + "H" + "L".repeat(n - k);

function noun(name, n, tokyo) {
  const known = WORDS.get(name);
  if (known && known.replace("!", "").length === n) return known;
  if (tokyo === 0 || tokyo > n) return flat(n);
  if (n === 1) return "H!";
  if (n === 2) return tokyo === 1 ? "LH" : "HL";
  if (n === 3) return tokyo === 2 ? "LHL" : "HLL";
  return high(n, tokyo === n ? n - 1 : tokyo);
}

const isVerb = (w) => w.pos === "動詞";
const isAdjective = (w) => w.pos === "形容詞";
const PAST = new Set(["た", "だ", "たら", "だら", "たろ", "たり", "だり"]);
const NEGATIVE = /^(へん|ん$|んかった|なあかん)/;
const LOW_ENDINGS = /^(?!なあかん)(やねん|やで|やろ|やん|や$|ねん|で$|な$|なあ|なぁ|ね$|よ$|わ$|わあ|さかい|けど|し$|です|でし|だ$|じゃ|なら|ばっか)/;

/** Whether a verb starts high. The Tokyo accent decides for verbs that are not listed: flat ones start high. */
function startsHigh(verb, tokyo) {
  if (HIGH_VERBS.has(verb.orig)) return true;
  if (LOW_VERBS.has(verb.orig)) return false;
  if (tokyo === 0) return true;
  return /五段/.test(verb.ctype ?? "") && (verb.orig?.length ?? 2) >= 3;
}

/** A verb with the endings that belong to it, as one pattern. */
function verbGroup(words, tokyo) {
  const n = words.reduce((sum, w) => sum + w.moras, 0);
  const up = startsHigh(words[0], tokyo);
  const ending = words.slice(1).map((w) => w.string).join("");
  const last = words[words.length - 1];
  if (words.some((w) => NEGATIVE.test(w.string) && w.string !== "ん") || /へん/.test(ending)) {
    if (/^んかった/.test(last.string)) return up ? high(n, n - 2 - (last.moras - 4)) : low(n, n - 2 - (last.moras - 4));   // 知らんかった HHHHLL
    const tail = words.filter((w) => w.pos === "助動詞").reduce((sum, w) => sum + w.moras, 0);
    const stem = n - tail;                                     // 行か|へん HL-LL, 食べ|へん LH-LL, 忘れ|へん HHL-LL
    if (/なあかん/.test(ending)) return up ? flat(stem) + high(tail, 2) : low(stem + 2).slice(0, stem + 2) + "L".repeat(tail - 2);
    return up ? high(n, Math.max(stem - 1, 1)) : low(n, Math.max(stem <= 2 ? stem : stem - 1, 1));
  }
  if (PAST.has(last.string) || words.length === 1 && /た(ら)?$/.test(last.string) || last.pos === "助動詞" && last.string.endsWith("た")) {
    const base = n - (/ら$|り$|ろ$/.test(last.string) ? 1 : 0);  // 買った HLL, 上がった HHLL, 食べた LHL, 見た HL
    return up ? high(n, Math.max(base - 2, 1)) : base <= 2 ? high(n, 1) : low(n, base <= 3 ? base - 1 : base - 2);
  }
  if (last.pos === "助動詞" && /^(ます|ん)$/.test(last.string) && /ま(す|せん)$/.test(ending)) return up ? high(n, n - 1) : low(n, n - 1);   // 行きます HHHL, 食べます LLHL
  return up ? flat(n) : low(n);
}

function adjectiveGroup(words) {
  const head = words[0], n = words.reduce((sum, w) => sum + w.moras, 0), stem = head.moras;
  if (/^(ええ|いい|よい|良い|ない|無い)$/.test(head.orig ?? head.string)) return n === 2 ? "LH" : high(n, 1);
  if (/^(おいしい|美味しい|しんどい)$/.test(head.orig)) return n <= 4 ? low(n, 3) : low(n, 3);
  if (head.cform?.includes("タ接続") || /かっ$/.test(head.string)) return high(n, Math.max(n - 3 - (n - stem > 1 ? n - stem - 1 : 0), 1));
  if (/[くう]$/.test(head.string)) return high(n, stem - 1);
  return high(n, Math.max(stem - 2, 1));                         // 高い HLL, おもしろい HHHLL
}

/** Units that share one pattern: a compound noun, a verb with its endings, an adjective with its endings, or a single word. */
function units(words) {
  const out = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    const group = [w];
    let j = i + 1;
    if (isVerb(w)) {
      while (j < words.length && words[j].chain && (words[j].pos === "助動詞" && !LOW_ENDINGS.test(words[j].string) || words[j].pos === "動詞" && words[j].pos_group1 !== "自立" || /^(て|で|たら|だら|たり|ちゃ|てる|たろ)$/.test(words[j].string) && words[j].pos_group1 === "接続助詞")) group.push(words[j++]);
      out.push({ group, kind: "verb" });
    } else if (isAdjective(w)) {
      while (j < words.length && words[j].chain && words[j].pos === "助動詞" && PAST.has(words[j].string)) group.push(words[j++]);
      out.push({ group, kind: "adjective" });
    } else if ((w.pos === "名詞" || w.pos === "接頭詞") && !(w.chain && (w.string === "ん" || w.string === "の"))) {
      while (j < words.length && words[j].chain && (words[j].pos === "名詞" || group[group.length - 1].pos === "接頭詞")) group.push(words[j++]);
      out.push({ group, kind: "noun" });
    } else {
      out.push({ group, kind: "word" });
    }
    i += group.length;
  }
  return out;
}

/** The pattern of one accent phrase: one letter per mora, and "!" where it falls at the end. */
export function kansaiPhrase(words, tokyo) {
  let out = "";
  for (const { group, kind } of units(words)) {
    const n = group.reduce((sum, w) => sum + w.moras, 0);
    const first = out === "";
    const fell = !first && (out.endsWith("L") || out.endsWith("!") || /HL+H*$/.test(out));
    let pattern;
    if (kind === "verb" && (first || group[0].pos_group1 === "自立")) pattern = verbGroup(group, group[0].acc);
    else if (kind === "verb") pattern = fell ? "L".repeat(n) : flat(n);
    else if (kind === "adjective") pattern = adjectiveGroup(group);
    else if (kind === "noun") pattern = first ? noun(group.map((w) => w.string).join(""), n, group.length === 1 ? group[0].acc : tokyo) : noun(group[0].string, n, group[0].acc);
    else {
      const w = group[0];
      if (first && WORDS.get(w.string)?.length === n) pattern = WORDS.get(w.string);
      else if (first) pattern = noun(w.string, n, w.acc);
      else if (fell || LOW_ENDINGS.test(w.string)) pattern = "L".repeat(n);
      else pattern = (PARTICLES[w.string] ?? flat(n)).slice(0, n).padEnd(n, "L");
      // The rise of a word that starts low moves to the last high mora: 学校 LLLH, 学校が LLLLH.
      if (!first && !fell && /^L*H$/.test(out) && out.length > 1 && pattern.startsWith("H")) {
        const rise = Math.max(pattern.indexOf("L"), 0) || pattern.length;
        out = "L".repeat(out.length);
        pattern = "L".repeat(rise - 1) + pattern.slice(rise - 1);
      }
    }
    out = out.replace("!", "") + pattern;
  }
  return out;
}
