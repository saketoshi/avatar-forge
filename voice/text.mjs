// A reply as written -> text that is read right: symbols, emoji, numbers, dates and English words.
const DIGITS = "ゼロ,イチ,ニー,サン,ヨン,ゴー,ロク,ナナ,ハチ,キュー".split(",");
const digits = (n) => [...n].map((d) => DIGITS[d]).join("");
const LETTERS = { A: "エー", B: "ビー", C: "シー", D: "ディー", E: "イー", F: "エフ", G: "ジー", H: "エイチ", I: "アイ", J: "ジェー", K: "ケー", L: "エル", M: "エム", N: "エヌ", O: "オー", P: "ピー", Q: "キュー", R: "アール", S: "エス", T: "ティー", U: "ユー", V: "ブイ", W: "ダブリュー", X: "エックス", Y: "ワイ", Z: "ゼット" };
const UNITS = { km: "キロメートル", cm: "センチメートル", mm: "ミリメートル", kg: "キログラム", mg: "ミリグラム", ml: "ミリリットル", mL: "ミリリットル", kcal: "キロカロリー", GB: "ギガバイト", MB: "メガバイト", TB: "テラバイト", "℃": "度", "°C": "度", "%": "パーセント", m: "メートル", g: "グラム", L: "リットル", W: "ワット", V: "ボルト" };
const unit = new RegExp(`(\\d)\\s?(${Object.keys(UNITS).sort((a, b) => b.length - a.length).join("|")})(?![A-Za-z])`, "g");
// Read as the words of our dictionary, which knows their accent: written in full width exactly like this.
const ACCENTED = new Map(["ＡＩ", "ＣｈａｔＧＰＴ", "ＧＰＴ", "ＧＤＰ", "Ｃｌａｕｄｅ", "Ｇｅｍｉｎｉ", "ＯｐｅｎＡＩ", "Ｇｏｏｇｌｅ", "Ａｎｔｈｒｏｐｉｃ", "ＹｏｕＴｕｂｅ", "Ｔｗｉｔｔｅｒ", "ＬＩＮＥ", "ＧｉｔＨｕｂ", "ＰＣ", "ＯＫ", "ＳＮＳ", "ＡＰＩ", "ＵＲＬ", "ＴＶ"].map((w) => [w.normalize("NFKC").toLowerCase(), w]));

// Everyday words the table of chibi-yomi leaves out.
const MORE = new Map(Object.entries({
  super: "スーパー", bad: "バッド", sad: "サッド", you: "ユー", hi: "ハイ", bye: "バイ", yes: "イエス", no: "ノー", movie: "ムービー", pop: "ポップ", tea: "ティー", app: "アプリ", mac: "マック", notion: "ノーション", web: "ウェブ", bot: "ボット", coding: "コーディング", programmer: "プログラマー", bug: "バグ", smartphone: "スマートフォン", headphone: "ヘッドホン", car: "カー", bus: "バス", basketball: "バスケットボール", golf: "ゴルフ", gym: "ジム", red: "レッド", gold: "ゴールド", new: "ニュー", old: "オールド", big: "ビッグ", hot: "ホット", set: "セット", go: "ゴー", top: "トップ", up: "アップ", on: "オン", off: "オフ", in: "イン", out: "アウト", and: "アンド", or: "オア", the: "ザ", is: "イズ", are: "アー", my: "マイ", we: "ウィー", it: "イット", why: "ワイ", how: "ハウ", who: "フー", im: "アイム", pro: "プロ", plus: "プラス", max: "マックス", mini: "ミニ", dl: "ダウンロード", nvidia: "エヌビディア", nasa: "ナサ", jaxa: "ジャクサ", unesco: "ユネスコ", unicef: "ユニセフ", ascii: "アスキー", ikea: "イケア", fix: "フィックス", mr: "ミスター", mrs: "ミセス", ms: "ミズ", dr: "ドクター", vs: "バーサス", dont: "ドント", lets: "レッツ",
}));
const CAPITALS = new Set(["ON", "OFF", "NEW", "SET", "TOP", "UP", "HOT", "BIG", "GO", "NO", "YES", "PRO", "MAX", "THE", "AND", "DL"]);     // the other short ones are said by their letters
const spelled = (word) => [...word.toUpperCase()].map((c) => LETTERS[c] ?? c).join("");

const ROWS = { "": "アイウエオ", k: "カキクケコ", s: "サシスセソ", t: "タチツテト", n: "ナニヌネノ", h: "ハヒフヘホ", m: "マミムメモ", y: "ヤ ユ ヨ", r: "ラリルレロ", w: "ワ   ヲ", g: "ガギグゲゴ", z: "ザジズゼゾ", d: "ダヂヅデド", b: "バビブベボ", p: "パピプペポ", f: "  フ  " };
const SPECIAL = { shi: "シ", chi: "チ", tsu: "ツ", ji: "ジ", fu: "フ", sh: "シ", ch: "チ", j: "ジ" };
/** A Japanese word in Latin letters (sakura), or null when it is not one. */
function romaji(word) {
  let rest = word, out = "";
  while (rest) {
    let m;
    if ((m = rest.match(/^([kstchpgdbz])(?=\1|(?:t(?=ch)))/)) && m[1] !== "h") { out += "ッ"; rest = rest.slice(1); continue; }
    if ((m = rest.match(/^(shi|chi|tsu|ji|fu)/))) { out += SPECIAL[m[1]]; rest = rest.slice(m[1].length); continue; }
    if ((m = rest.match(/^(sh|ch|j|[knhmrgbp]y)([auo])/))) { out += (SPECIAL[m[1]] ?? ROWS[m[1][0]][1]) + "ャュョ"["auo".indexOf(m[2])]; rest = rest.slice(m[0].length); continue; }
    if ((m = rest.match(/^([kstnhmyrwgzdbpf]?)([aiueo])/)) && ROWS[m[1]]["aiueo".indexOf(m[2])] !== " ") { out += ROWS[m[1]]["aiueo".indexOf(m[2])]; rest = rest.slice(m[0].length); continue; }
    if (/^n(?![aiueoy])/.test(rest)) { out += "ン"; rest = rest.slice(1); continue; }
    return null;
  }
  return out;
}

function foreign(word, english) {
  const key = word.toLowerCase(), joined = key.replace(/[-.' ]/g, "");
  const known = (k) => ACCENTED.get(k) ?? english.get(k) ?? MORE.get(k) ?? (k.endsWith("s") && english.get(k.slice(0, -1)) ? `${english.get(k.slice(0, -1))}ズ` : undefined);
  if (word.length < 4 && word === word.toUpperCase() && !ACCENTED.has(key) && !CAPITALS.has(word)) return spelled(word);     // IT, not it
  const found = known(key) ?? known(joined);
  if (found) return found;
  const parts = word.split(/[-.]|(?<=[a-z])(?=[A-Z])/).filter(Boolean);
  if (parts.length > 1) return parts.map((part) => foreign(part, english)).join("");
  return (word !== word.toUpperCase() && word.length > 3 && romaji(key)) || spelled(word);
}

// Words whose reading the words around them decide, which the dictionary gets wrong.
const CONTEXT = [
  [/辛(?=[いかくけ])(?=(?:い|くて|かった)(?:カレー|料理|もの|物|食べ|ラーメン|味|キムチ|ソース|お菓子|の(?:が好き|は苦手|も好き|が苦手)))/g, "から"], [/(激|ピリ|甘|塩)辛/g, "$1から"], [/辛(?=[いかくけ])/g, "つら"],
  [/(そんな|こんな|あんな|どんな|ような|みたいな|という|って|[たるいう])風(?=[にな]|だ(?!け))/g, "$1ふう"], [/(?<=^|[^そ])の他(?=[のにはも])/g, "のほか"], [/(?<![一-鿿])他(?=[のにはも])/g, "ほか"],
  [/間(?=[をが]?(?:空|あ)[けい])/g, "ま"], [/明後日/g, "あさって"], [/一昨日/g, "おととい"], [/美味(?=[しい])/g, (_, at, whole) => (whole[at + 2] === "し" ? "おい" : "うま")],
  [/(?<=月)1日(?!間|中)/g, "ついたち"], [/重複/g, "ちょうふく"], [/汚(?=[さしすせそ])/g, "よご"], [/空の(?=箱|瓶|びん|缶|コップ|ペット|財布|容器|状態|器|グラス)/g, "からの"], [/お腹/g, "おなか"], [/大人気(?!な[いかくさ])/g, "だいにんき"], [/生憎/g, "あいにく"], [/一ぴき/g, "いっぴき"], [/二割/g, "2割"], [/玩具/g, "おもちゃ"], [/(青|初)紅葉|紅葉(?=狩|の手|饅|まんじゅう|おろし)/g, (_, first = "") => `${{ 青: "あお", 初: "はつ" }[first] ?? ""}もみじ`], [/紅葉/g, "こうよう"], [/お祖父/g, "おじい"], [/お祖母/g, "おばあ"], [/店員/g, "てんいん"], [/四(?=すみ|隅)/g, "よ"], [/(?<=[いなたるの])時(?=[。、はにのもが]|$)/g, "とき"],
  [/(?<=[一-鿿ぁ-ん])最中(?=[をはが](?:食|買|お))/g, "もなか"],
];

/** Two commas (、、) stand for …, a longer pause. `english` is a Map of lower-case words to their readings in katakana. */
export function speakable(text, english = new Map()) {
  let s = String(text).normalize("NFKC").replace(/^[ \t]*(\d{1,2})[.)][ \t]+/gm, "$1、").replace(/^[ \t]*[・•*-][ \t]*(?=\S)(?!\*)/gm, "");
  s = s.replace(/```[\s\S]*?```/g, "。").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "リンク").replace(/[*_`]+|#+(?!\d{3})/g, "");
  s = s.replace(/[(（](笑|笑い|泣|汗|怒)[)）]/g, "").replace(/(?<=[ぁ-ヿ一-鿿!?。])[wｗ]+(?=$|[\s。、!?])/g, "");
  s = s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}♪♫★☆♡♥]+/gu, "。");
  s = s.replace(/ー*[〜~]+(?=[。、!?\s]|$)/g, "ー").replace(/([\da-zA-Z℃%時分日月年円度個人歳回])\s?[〜~→]\s?(?=\d)/g, "$1から").replace(/[〜~]/g, "ー");
  s = s.replace(/(?<![\d/])([1-9])\/([2-9]|10)(?![\d/])(?=\s*(?:以[上下]|くらい|ぐらい|ほど|程度|に減|を占|の[量値確割]|カップ))|(?<=約|の)([1-9])\/([2-9]|10)(?![\d/])/g, (all, a, b, c, d) => (+(a ?? c) < +(b ?? d) ? `${b ?? d}ぶんの${a ?? c}` : all));
  s = s.replace(/(\d{4})\/(\d{1,2})\/(\d{1,2})/g, "$1年$2月$3日").replace(/(?<![\d/])(1[0-2]|[1-9])\/([12]\d|3[01]|[1-9])(?![\d/])/g, "$1月$2日");
  s = s.replace(/(?<!\d)([01]?\d|2[0-4]):([0-5]\d)(?!\d)/g, (_, h, m) => `${+h}時${+m ? `${+m}分` : ""}`);
  // Numbers to call for help are said as people say them, so that they are heard right.
  if (/110|119|118|189/.test(s) && /危|あぶな|あぶね|危険|警察|救急|消防|通報|電話|相談|番/.test(s)) {
    const call = { 110: "ヒャクトーバン", 118: "イチイチハチバン", 119: "ヒャクジューキューバン", 189: "イチハチキューバン" };
    s = s.replace(/(?<![\d.,])(110|118|119|189)(?:番)?(?=[にへかだでとやをは。、!?\s)]|なら|まで|$)/g, (_, n) => call[n]);
  }
  s = s.replace(/[#♯](\d{3,})/g, (_, n) => `シャープ${digits(n)}`);
  s = s.replace(/(?<![\d,])0\d{1,4}(?:-\d{1,4}){1,3}(?!\d)/g, (n) => n.split("-").map((part) => digits(part)).join("、"));   // telephone
  s = s.replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  s = s.replace(/(\d+)\.(\d+)\.(\d+)/g, "$1てん$2てん$3");
  s = s.replace(/(?<=\d)[-−](?=\d)/g, "の");
  s = s.replace(/(?<![\dA-Za-z])[-−](?=\d)/g, "マイナス");
  s = s.replace(/(\d)\s?km\/h/g, "$1キロ").replace(/時速(?=\d+キロ)/g, "").replace(/(\d+(?:\.\d+)?)キロ(?!メ|グ|カ|バ)/g, (all, n, at, whole) => (/km\/h/.test(text) ? `時速${n}キロ` : all));
  s = s.replace(/([A-Za-z0-9])@(?=[A-Za-z])/g, "$1アット").replace(/\.(com|jp|net|org)\b/g, (_, end) => `ドット${end === "com" ? "コム" : end === "net" ? "ネット" : end === "org" ? "オルグ" : "ジェーピー"}`);
  s = s.replace(unit, (_, n, u) => n + UNITS[u]);
  s = s.replace(/[¥￥](\d+)/g, "$1円").replace(/\$(\d+(?:\.\d+)?)/g, "$1ドル").replace(/&/g, "アンド").replace(/±/g, "プラスマイナス").replace(/\+/g, "プラス").replace(/×/g, "かける").replace(/÷/g, "わる").replace(/=/g, "イコール");
  s = s.replace(/(?:Mr|Mrs|Ms|Dr)\.|[A-Za-z][A-Za-z'’.-]*[A-Za-z]|[A-Za-z]/g, (word) => foreign(word.replace(/\.$/, "").replace(/’/g, "'"), english));
  for (const [from, to] of CONTEXT) s = s.replace(from, to);
  s = s.replace(/…+|\.{2,}|‥+/g, "、、").replace(/[—―─–]+/g, "、").replace(/([!?])[!?]+/g, (m) => m.includes("?") ? "?" : "!");
  return s.replace(/[\s　]*\n[\s　]*/g, "。").replace(/(?<=\d)[ 　]+(?=\d)/g, "、").replace(/[ 　]+/g, "").replace(/、+(?=[。!?])/g, "").replace(/([!?。])。+/g, "$1").replace(/、{3,}/g, "、、").replace(/^[。、\s]+/, "").trim();
}

/** The table of a chibi-yomi word file, single words only. */
export function englishWords(tsv) {
  return new Map(tsv.split("\n").slice(1).map((line) => line.split("\t")).filter(([word, reading]) => reading && /^[a-z'.-]+$/i.test(word)).map(([word, reading]) => [word.toLowerCase(), reading.replace(/'/g, "")]));
}

/** Sentences to speak one after another, with the pause after each in seconds. */
export function sentences(text) {
  return (text.match(/[^。!?]+[。!?]*[」』）)]*|[。!?]+/g) ?? []).map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s))
    .map((s) => (/[。!?][」』）)]*$/.test(s) ? s : `${s}。`));
}
