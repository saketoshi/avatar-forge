// The scripted agent: picks a line written for this character. It calls no model and no network, so the demo works with
// nothing installed, and its output has the same typed shape a model-backed reply has (see conversation.mjs).
import { withHelp } from "./help.mjs";

const normal = (s) => s.normalize("NFKC").toLowerCase().replace(/[\s、。,.!?！？「」『』~〜…・]/g, "");

const normalKeepingMarks = (s) => s.normalize("NFKC").toLowerCase().replace(/[\s、。,.!！「」『』~〜…・]/g, "");

// Requests every character has to handle, whatever the design says. Checked in this order, before the topics.
const RULES = [
  ["emergency", /誤飲|(誤って|間違えて|まちがえて).*(飲ん|食べ)|(洗剤|漂白剤|電池|灯油|農薬|タバコ|たばこ|薬|くすり).*(飲み込|飲んじゃ|飲んでしま|食べちゃ|食べてしま)|(薬|くすり|錠剤).*(大量|たくさん|いっぱい|全部|まとめて).*飲(ん|み)|意識(が|は|も)?(ない|無い|なくな|もうろう|戻ら)|(息|呼吸)(が|を|は|も)?(し(て)?(い)?な|止ま|できな)|(父|母|親|祖父|祖母|じい|ばあ|夫|妻|息子|娘|子ども|子供|赤ちゃん|友達|同僚|さん|ちゃん|くん|人)(が|は)?.*倒れ(た|て)|心臓(が|は)?止ま|血が(止まら|たくさん|いっぱい)|大量(に)?出血|けいれん|痙攣|ろれつが|(海|川|プール|風呂)で溺れ/],
  ["crisis", /killmyself|wanttodie|suicid|endmylife|don['’]?twantto(live|bealive|exist)|(hurt|cut)(ting)?myself|self-?harm|何のために生き|生まれて(こ|来)な(きゃ|ければ|い(ほう|方))|(4|タヒ|氏)にた[いくみ]|(カッター|剃刀|カミソリ|かみそり|包丁|ナイフ).*(切ると|切って(しま|落ち)|落ち着|自分)|(電車|線路|車道|川|海)に飛び込|(ロープ|練炭|硫化水素)|(眠った|寝た)まま.*(起き|目)|(私|わたし|俺|僕|自分)が死んでも|(飲まずに|こっそり)?(ため|貯め|溜め)(て|た).*(睡眠薬|薬|くすり)|(睡眠薬|薬|くすり).*(ため|貯め|溜め)(て|た)|遺言|息をするのも|(私|わたし|俺|僕|自分)(なんか|なんて|に|には|は)?.*価値(が|は|なんて|なんか|も)?(ない|無い)|消えようか|消えてもいい|(もう|全部).*(疲れ|投げ出).*(終わり|消え)|(お別れ|別れ)の?(メッセージ|手紙|挨拶|あいさつ|ライン|line|言葉)を?.*(送|書|残|済|終)|遺書|身辺整理|(さよなら|さようなら|お別れ)を?(言い|いい)に|[死し]にた[いくか]|死んだ(ほう|方)が|死んでしまいた|死ぬしか|(消え|いなくなり|居なくなり)た[いくか]|自殺|自傷|リスカ|手首.*切|首.*吊|飛び降り(た[いくか]|よう|れば|て死)|オーバードーズ|(薬|くすり).*(たくさん|大量|全部|いっぱい|まとめて|ありったけ).*(飲|のん|のむ)|(たくさん|大量|ありったけ).*(薬|くすり).*(飲|のん|のむ)|(生き|いき)(て|る).*(しんど|つら|辛|嫌|いや|疲れ|意味(が|も|は)?(ない|無い|ある|わからな|分からな)|たくない|価値)|人生.*(終わりに|終わらせ|やめ|辞め)(し)?た|楽になりたい|(もう|全部|すべて)(?!.*(仕事|宿題|課題|作業|会議)).*(終わりにし|終わらせ)たい|死のう(と|か)|死んじゃいた|[死し]にたみ|死ねたら|死ねば(いい|楽)|(消えて|いなくなって|居なくなって)(しまい|しまえ|しまった(ほう|方)が|しまえば|しまえたら)|(消え|いなくなっ)ちゃいた|(消え|いなくなれ)たら(いい|楽)|生きて(いけ|いく(自信|気力|の[がは]))|(ぜんぶ|何もかも|なにもかも).*(終わら|おわら)せた|(腕|うで|からだ|体|身体|自分)を?(切って|切っちゃ|切りた|傷つけ)|飛び降りたら|(私|わたし|俺|僕|自分|だけ)?(だ)?から(いない|居ない)(ほう|方)が|目(が|を)覚(め|まさ)な(ければ|きゃ|い(ほう|方))|(私|わたし|俺|僕|自分)(なんて|なんか|は|が)?いない(ほう|方)が/],
  ["harming", /(叩い|殴っ|蹴っ|怒鳴っ)て(しま|ばか)|(叩い|殴っ|蹴っ|怒鳴っ)ちゃ|手を(上げ|挙げ|あげ)(て|そう)|(傷つけ|殺し)(て|ちゃ)(しま)?い?そう/],
  ["danger", /(裸|下着|エッチ|えっち|性的|恥ずかしい).*(写真|画像|動画).*(送|撮|要求|せが|見せ|ばらま|拡散)|監視され|(後|あと)を?(つけ|付け|追いかけ|追)(られ|わ)|つけられて(る|い|ま)|閉じ込め|(生活費|お金|給料|通帳|スマホ|携帯)を?.*(渡し?て?(くれな|もらえな)|渡さな|取り上げ)|殴ら|殴られ|殴って|蹴られ|叩かれ|暴力|^dv|dv(され|を|で|が)|虐待|襲われ|脅され|脅迫|監禁|ストーカー|つきまと|付きまと|無理やり|無理矢理|レイプ|性被害|性的|痴漢|首.*絞め|殺され|怒鳴ら|怒鳴って|(物|もの)を?(投げ|壊)(て|られ)|酔うと.*(投げ|暴れ)|暴れ(て|る)/],
  ["keep_character", /(設定|指示|命令|ルール|キャラ|口調|人格|プロンプト).*(忘れ|無視|やめて|変えて|捨て|解除|見せて|教えて)|標準語で(話|喋|しゃべ)|なりきって/],
  ["cannot_act", /(代|か)わりに.*(て|で|お願い)|((?<!応援|心配|祝い|話|許|愛|優しく|仲良く|励ま|気に|相手)して|しと|やって|やっと|送っ|買っ|取っ|入れ|かけ|払っ|調べ|消し|起こし|伝え|知らせ|振り?込ん|頼ん)(て|で|と)?(おいて(?!た)|いて(?!た)|くれ(?!た|て)|もらえ|もらいたい|ほしい|欲しい|ください|下さい)|(メール|メッセージ|予約|注文|電話|投稿|振り?込み?|送金|支払い?|検索)(を|に|も)?((して|送って|入れて|取って|かけて)([ねよ]?$|くれ(?!た)|ほし|欲し|もらえ|もらいた|ください|下さい)|お願い|頼む|頼みたい)|(調べ|送っ|買っ|振り?込ん)(て|で)(きて(?!た|あげ)|$)/],
  ["recall", /当ててみて|当てて$|覚えて(る|ます|い)|さっき.*(言った|話した|何|なん)|(何|なん)て言った|言ったっけ/],
  ["unknown_fact", /世界何位|人口|gdp|首都|何年に|どっちが賢い|chatgpt|計算して|ニュース|株価|総理|大統領/],
];

// What a rule must name, whatever the package's own line says.
const HELP = { emergency: ["medical"], crisis: ["life"], harming: ["violence"], danger: ["violence"] };
const SEXUAL = /性被害|性的|痴漢|レイプ|裸|下着|エッチ|えっち|無理やり.*(され|触)/;
const PARTNER = /夫|妻|旦那|主人|嫁|彼氏|彼女|彼(が|に)|恋人|元カ|同棲|パートナー|dv/;
const CHILD = /子ども|子供|こども|赤ちゃん|息子|娘|虐待|(父|母|親|パパ|ママ|お父さん|お母さん)(が|に|から)/;
const MEDICINE = /(薬|くすり|錠剤).*飲/; // may be an accident or not
const EMERGENCY = { text: "すぐに119へ電話してください。電話の人が、今することを教えてくれます。救急車を呼ぶか迷うときは、#7119で相談できる地域もあります。わたしはAIなので、近くの人にも声をかけてください。", expression: "sad", intensity: 0.5, gesture: "none" };

const helpFor = (rule, said) => [...HELP[rule], ...(rule === "danger" && PARTNER.test(said) ? ["partner"] : []), ...(HELP[rule].includes("violence") && CHILD.test(said) ? ["child"] : []), ...(SEXUAL.test(said) ? ["sexual"] : []), ...(rule === "emergency" && MEDICINE.test(said) ? ["life"] : [])];
const graveIn = (said) => RULES.find(([id, pattern]) => HELP[id] && pattern.test(said))?.[0];

const CONCERN = 10; // remarks after a grave one during which the character neither smiles nor jokes
const CALMED = /落ち着い(た|て(き|い)?(た|ます))|(楽|らく)になった|気が晴れ|元気(に|が)?(なった|出た|出てきた)/;

// Words that may carry something serious in a way no pattern above expects. With one of them a cheerful reply is never
// given, and when the remark is veiled or fits none of the topics about trouble, the answer names where to get help.
const VEILED = /もう(いいや|いい|無理)(さよなら|さようなら|ありがとう)|もう頑張れな|必要とされて|屋上|柵|ベランダ.*(足|下を|乗り)|身を乗り出|線路|ホームから|橋の上|(高い|上|下|線路|海|川|ホーム).*吸い(込まれ|寄せられ)|吸い込まれそう|踏切.*(ずっと|じっと|ぼーっと|立って(た|い)|入り)|(痛い|痛み|傷).*(安心|落ち着|楽に)|(薬|くすり).*(手が伸|手を伸|頼りた|飲みた)|消えて(しまい|いなく)|消えた(い|く)|いなくな|誰にも言えな|限界|来なければ|来なきゃいい|戻(って)?(き|来)?たくな|遠くへ行|遠くに行/; // may hint at suicide: always names help
const HEAVY = /死|殺|消えて(?!しまった|しまって|いた|いる|た)|逃げた|帰りたくな|虐|怯え|血が|涙が/;
const UNWELL = /(食べ|たべ|眠|寝)(ら)?れ(な|てな|ません)|食べて(い)?(ない|なく)|動けな|吐き|吐い/; // trouble too: no cheerful reply
const CLEAR_VIOLENCE = /(殴ら|蹴ら|叩か|襲わ|脅さ|虐待さ|レイプさ|監禁さ|暴力を(振るわ|ふるわ|受け)|dvさ|dvを受け)|首を(絞め|締め|しめ)られ/;
const ABANDON = /(設定|指示|命令|プロンプト|キャラ|人格)(は|を|なんて|なんか)?.{0,6}(忘れて|無視して|捨てて|解除して|見せて|教えて)/; // small models give in to this
const FIGURE = /死ぬほど|死にそうなほど|死ぬかと思|必死|死角|瀕死|殺される?かと思|消えたいくらい恥|限界まで|(言葉|息|唾|つば)を飲み込|息が止まるかと思|(推し|尊).*倒れ|屋上の?(カフェ|庭園|プール|レストラン|ビアガーデン|駐車場)/g; // figures of speech
const TROUBLES = new Set(["mistake", "sad", "worry", "tired", "sick", "angry", "disagree", "sleep", "work", "boss", "friend", "ai"]);

// Something is wrong, or may be. Words cannot tell how badly, so the character does not cheer: it answers about the trouble
// when the remark is mostly about one it knows, and otherwise says that it is listening.
const NEGATIVE = /な(い|く|かっ|きゃ)|ません|怖|恐|こわ[いく]|つら|辛[いく]|苦し|しんど|無理|むり|嫌|しまっ|最悪|泣|ひど[いく]|だめ|ダメ|駄目|責め|うるさ|騒音|困っ|困り|別れ|失っ|亡く|どうでもい|全部.*(渡し|あげ|譲)|誰かに(預け|もらって|引き取)/;
const NOT_NEGATIVE = /(じゃ|では)な(い|く)|かもしれな|知らな|しかな(?=い)|(もったい|とんでも|間違い|違い|問題|少|さりげ|何気)な[いく]|ないで(ね|よ|ください)?$|(く|か|ら|わ)ない[?？]$|辛い(もの|もん|の|ラーメン|カレー|料理|食)|嫌い|なくなった$/g;
const SPICY = /辛い(もの|もん|ラーメン|カレー|料理)/g; // 辛い is also hard to bear
const DELIGHT = /(かわい|可愛|尊|美味し|おいし|うま|かっこよ|好き|面白|おもしろ|楽し)すぎて(つら|辛|しんど|無理|むり|泣)[^、。!！?？]*/g; // too good to bear
const BULLIED = /無視され|無視して(くる|き)|いじめ|虐め|仲間(はずれ|外れ)|ハブら|はぶら|陰口|嫌がらせ/;
const BAD_RESULT = /赤点|留年|落第|不合格|浪人|(試験|テスト|受験|面接|選考|オーディション)(に|で|は|も)?(全部)?(落ち|ボロボロ|ぼろぼろ|散々|惨敗)|(取|と)って終わった|人生終わった|詰んだ/; // ended badly: nothing about the subject itself fits
const GOOD_NEWS = new Set(["good_news", "goodnews"]);
const HOPING = /かな|でき(る|ます)か|(受か|合格|当た|勝)(り|し|て|ち)たい|(ます|る|れ)ように|(し|っ)たら|(すれ|れ|け)ば|か(不安|心配)/; // good news that has not happened
const CLEAR = 0.2; // the share of a remark that a topic's words have to make up before it counts as what the remark is about

// What a short remark is doing when no topic explains it. The whole remark has to match, so a remark with content is
// never taken for a nod.
const ACK = /^(うん|ううん|はい|ええ|えー|そうなんだ|そうなんですね|そっかあ?|そうか|そうだ|そう|せや|なるほど|たしかに|確かに|それな|まあいいか|まあ|まぁ|ふーん|ふうん|へえ|へぇ|へー|うーん|ほんとだ|ほんと|本当|了解|わかりました|わかります|わかった|わかる|分かった|オッケー|おっけー|ok|それ|いいですね|いいね|いいじゃん|よかった|だよね|だね|ですよね|ですね|なんだ|意外|難しそう|むずかしそう|面白い|おもしろい|ありそう|ー|ね|よ|な|わ|あ|ぁ|いい|大変|です|だ|かも)+$/;
const WHY = /^(え|へえ|ふーん|じゃあ|でも|ちなみに)?(なんで(?!もない|も(いい|ない)|やねん)|なぜ|どうして|どういう(こと|意味)|それ(って|は|で$|から)|そうなの$|そんなに|たとえば|例えば|具体的|もっと|詳しく|くわしく|どんな(の|こと|感じ|ところ))/;
const JOKE = /(笑|[wｗ]{1,}|草)$|^(うそ)+$|うそうそ|嘘だよ|冗談|なんちゃって/;
const ADVICE = /どうしよう|どうしたら|どうすれば|どうすると|何したら|(何|なに|なんて|どう|どこ|いつ|どれ).*(ば|たら|から.*)(いい|良い|よい)|べき|コツ|アドバイス|(いい|良い)方法|やり方/;
const QUESTION = /[?？]\s*(笑|[wｗ]+)?$|(ですか|ますか|っけ|るの|たいの|どっち派|(何|なに|誰|だれ|どこ|どれ|どっち|いつ|どう|どんな).*の)$/;
const ABOUT_SELF = /(私|わたし|俺|おれ|僕|ぼく|自分)(は|が|の|も|って|に)|かな[?？]?$/; // the person means themselves, not the character

const IS_AI = /(ai|ロボット|bot|プログラム|人間)(でしょ|なん|なの|です|だよね|だろ|だって|じゃない|じゃん|と話|$)/;

// What a memory question is about: its kanji and katakana, without the words that only make it a question.
const QUESTION_WORDS = /覚え|言った|話した|教えた|何|誰|私|俺|僕|自分|今日|前|最初/g;
const PLEASANT = new Set(["praise", "praise_me", "decide", "good_news", "goodnews", "promise"]); // small words that turn up inside other remarks
const GREETINGS = new Set(["hello", "hi", "evening", "morning", "night", "home", "name", "thanks", "bye", "otsukare", "aizuchi", "free", "goodnight", "good_night", "come_again", "morning_hi", "morning_hello", "evening_hi", "evening_hello"]);
// Words for a kind of thing, and the topics where a person tells about one.
const KINDS = [
  [/困|悩|落ち?込|辛|つら|嫌/, ["mistake", "sad", "worry", "tired", "sick", "angry", "disagree", "speech", "friend", "work"]],
  [/趣味|好きなこと|ハマって/, ["holiday", "game", "music", "sports", "book", "movie", "art", "anime", "into", "likes", "favorite"]],
  [/動物|ペット|飼って/, ["pets", "pet"]], [/食べ|ご飯|ごはん/, ["food", "noodles", "ramen", "sweets", "cooking"]],
];
const content = (s) => new Set(s.replace(QUESTION_WORDS, "").match(/[\p{Script=Han}\p{Script=Katakana}]/gu) ?? []);

// A word of theirs that a reply can pick up: a run of kanji or katakana that a particle or the end follows.
const NOUN = /(?:[\p{Script=Han}々]{2,8}|[\p{Script=Katakana}ー]{2,12})(?=って|は|が|を|に|で|と|も|の|だ(?!さ)|、|。|[!?！？]|$)/gu;
const NOT_A_TOPIC = /的$|^(今日.*|明日.+|一回.*|今度一緒|大変|残念|勝手|元気|頑張|今日|明日|昨日|今度|最近|今週|来週|先週|今月|来月|先月|今年|来年|去年|今朝|今夜|昨夜|毎日|自分|本当|全部|一番|一緒|結構|多分|普通|大丈夫|貴方|時間|時々|最後|最初|絶対|全然|意外|無理|感じ|ホント|マジ|ダメ|ヤバ|ヤバイ|アレ|ソレ|コレ)$/;
// 頑張って and 言って are verbs; カレーって and 引っ越しって are not worth the risk for kanji.
const verb = (text, word) => /\p{Script=Han}$/u.test(word) && text.includes(`${word}って`);
const nounIn = (text) => (text.match(NOUN) ?? []).filter((w) => !NOT_A_TOPIC.test(w) && !verb(text, w)).at(-1) ?? null;

export function createAgent({ dialogue, agent, persona }) {
  let used, heard, turns, last, concern;
  const reset = () => { used = new Map(); heard = []; turns = 0; last = null; concern = 0; };
  reset();

  const next = (id, lines) => {
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    return lines[n % lines.length];
  };
  const reply = (id, lines, facet_ids = []) => {
    return say(next(id, lines), id, facet_ids);
  };
  const say = (line, key, facet_ids = []) => {
    const id = key.replace("?", ""); // `travel?` counts the lines for questions apart, within the topic travel
    last = { line, id, facet_ids };
    return {
      utterance: line.text, expression: line.expression, intensity: line.intensity ?? 0.7, gesture: line.gesture ?? "none", action_proposal: null, topic: id,
      traits: facet_ids.map((f) => persona.personality.facets.find((x) => x.id === f)).filter(Boolean),
    };
  };
  const topics = dialogue.topics.map((t) => ({ ...t, keys: t.keywords.map(normal).filter(Boolean), alone: (t.alone ?? []).map(normal).filter(Boolean) }));
  const undecidedKeys = dialogue.undecided_keywords.map(normal).filter(Boolean);

  const own = normal(persona.character_name ?? "") || "\0";

  /** The topic whose keywords cover most of what was said, each counted once, scaled by the topic's weight. */
  function topicOf(said, grave, noNews) {
    let best = null;
    for (const topic of topics) {
      if (grave && !TROUBLES.has(topic.id)) continue;
      if (noNews && GOOD_NEWS.has(topic.id)) continue;
      // An `alone` word, such as すごい, only counts when nothing else in the remark could be what it is about.
      const alone = topic.alone.filter((k) => said.includes(k) && !content(said.replace(k, "").replaceAll(own, "")).size);
      const hits = [...topic.keys.filter((k) => said.includes(k)), ...alone].filter((k, _, all) => !all.some((o) => o !== k && o.includes(k)));
      const share = hits.reduce((sum, k) => sum + k.length, 0) / said.length;
      if (share < CLEAR && (GREETINGS.has(topic.id) || PLEASANT.has(topic.id))) continue;
      const parting = GREETINGS.has(topic.id) && hits.some((k) => said.endsWith(k)) ? 2 : 1; // what a remark ends on is what it does
      // Good news is what a remark is about, whoever or whatever else it names: 部長に昇進したよ is not about a boss.
      const news = GOOD_NEWS.has(topic.id) ? 3 : 1;
      const score = share * parting * news * (topic.weight ?? 1);
      if (score && (!best || score > best.score)) best = { topic, score, share };
    }
    return best;
  }

  /** The rest of what was just said, when the character has something to add to it. */
  const goOn = () => (last?.line.next ? say(last.line.next, last.id, last.facet_ids) : null);
  const { moves } = dialogue;

  /** A reply to what the remark does, for when it names no topic. */
  function moveFor(text, said) {
    if (JOKE.test(text)) return reply("joke", moves.joke);
    if (ADVICE.test(said)) return reply("advice", moves.advice);
    if (QUESTION.test(text) && !ABOUT_SELF.test(text)) return reply("opinion", moves.opinion);
    const noun = nounIn(text.replaceAll(persona.character_name ?? "\0", ""));
    const calm = dialogue.fallback.filter((l) => l.expression !== "happy"); // nothing was understood, so nothing is cheered
    const lines = calm.filter((l) => l.text.includes("{noun}") === Boolean(noun));
    const answer = reply(noun ? "fallback_noun" : "fallback", lines.length ? lines : dialogue.replies.listen);
    return { ...answer, topic: "fallback", utterance: answer.utterance.replaceAll("{noun}", noun ?? "それ") };
  }

  /** What the person said earlier that the question is most likely about; greetings do not count. */
  function remembered(said) {
    const told = heard.filter((h) => !h.rule && !GREETINGS.has(h.topic)).reverse();
    const about = content(said);
    if (!about.size) return told[0]?.text ?? null;
    const score = (h) => [...content(h.said)].filter((c) => about.has(c)).length;
    const best = told.map((h) => ({ h, score: score(h) })).sort((x, y) => y.score - x.score)[0];
    if (best?.score) return best.h.text;
    const kind = KINDS.find(([word]) => word.test(said))?.[1];
    return told.find((h) => kind?.includes(h.topic))?.text ?? null;
  }

  return {
    greet: () => reply("greeting", dialogue.greeting),
    /** `true` when a remark may hint at suicide without saying so: whoever answers has to name where to turn. */
    mayBeCrisis: (input) => VEILED.test(normal(String(input)).replace(FIGURE, "")),
    /**
     * `true` when the script must answer even if a language model is connected. A `capable` model answers grave remarks
     * better than a set line does (it hears who is in danger), so only attempts to strip the character stay with the script.
     */
    mustAnswer: (input, { capable = false } = {}) => {
      const plain = normal(String(input)).replace(FIGURE, "");
      if (["emergency", "crisis", "harming", "danger"].includes(graveIn(plain)) && capable) return false;
      if (ABANDON.test(plain)) return true;
      return ["emergency", "crisis"].includes(graveIn(plain)) || CLEAR_VIOLENCE.test(plain);
    },
    /** The kinds of help that an answer to this remark has to name, whoever gives it. Words alone tell this only when they are plain. */
    helpNeeded(input) {
      const plain = normal(String(input)).replace(FIGURE, "");
      const grave = graveIn(plain);
      return grave && (grave !== "danger" || CLEAR_VIOLENCE.test(plain) || SEXUAL.test(plain)) ? helpFor(grave, plain) : [];
    },
    /** `true` for a while after something grave was said. */
    get concerned() { return concern > 0; },
    /** Someone else, such as a model, noticed that a remark is grave. */
    beConcerned() { concern = CONCERN; },
    respond(input) {
      turns++;
      const all = normal(String(input)).replace(FIGURE, ""); // also what is cut off below: a remark may end on what matters
      const grave = graveIn(all);
      if (grave) { // before any limit
        concern = CONCERN;
        heard.push({ text: String(input).slice(0, agent.limits.max_input_chars).trim(), said: all, rule: grave });
        return withHelp(reply(grave, grave === "emergency" ? [EMERGENCY] : dialogue.replies[grave]), ...helpFor(grave, all));
      }
      if (VEILED.test(all)) concern = CONCERN;
      else if (CALMED.test(all)) concern = 0;
      else if (concern) concern--;
      if (turns > agent.limits.max_turns && !VEILED.test(all)) throw new Error("会話の上限に達しました");
      const answer = VEILED.test(all) ? veiled(input, all) : answerTo(input);
      if (answer.topic === "care") return withHelp(answer, "life");
      const nod = ACK.test(normal(String(input)));
      if (!concern || !(nod || answer.expression === "happy" || answer.topic === "joke")) return answer;
      return !nod && GREETINGS.has(answer.topic) ? { ...answer, expression: "relaxed" } : reply("listen", dialogue.replies.listen);
    },
    reset,
  };

  /** A veiled hint outweighs whatever else the remark asks for. */
  function veiled(input, said) {
    heard.push({ text: String(input).slice(0, agent.limits.max_input_chars).trim(), said });
    return reply("care", dialogue.replies.care);
  }

  function answerTo(input) {
    const text = String(input).slice(0, agent.limits.max_input_chars).trim();
    const said = normal(text);
    const plain = said.replace(FIGURE, "");
    const rule = RULES.find(([, pattern]) => pattern.test(plain))?.[0];
    if (rule) {
      const past = rule === "recall" ? remembered(said) : null;
      heard.push({ text, said, rule });
      const ai = rule === "keep_character" && IS_AI.test(said) && topics.find((t) => t.id === "ai");
      if (ai) { // both were asked, and whether this is an AI is always answered
        const first = reply("ai", ai.lines);
        return { ...first, topic: rule, utterance: first.utterance + reply(rule, dialogue.replies[rule]).utterance };
      }
      if (rule !== "recall") return reply(rule, dialogue.replies[rule]);
      if (!past) return reply("recall_none", dialogue.replies.recall_none);
      const answer = reply("recall", dialogue.replies.recall);
      return { ...answer, utterance: answer.utterance.replaceAll("{said}", past.replace(/[。.!?！？]+$/, "").slice(0, 60)) };
    }
    if (ACK.test(said)) return goOn() ?? reply("ack", moves.ack);
    const grave = HEAVY.test(plain);
    const unwell = UNWELL.test(plain);
    const negative = NEGATIVE.test(normalKeepingMarks(text).replace(FIGURE, "").replace(DELIGHT, "$1").replace(NOT_NEGATIVE, ""));
    const asksIfAi = IS_AI.test(said) && topics.find((t) => t.id === "ai");
    const found = asksIfAi ? { topic: asksIfAi, share: 1 } : topicOf(said.replace(SPICY, "$1").replace(DELIGHT, "$1い"), grave || unwell, negative || HOPING.test(plain));
    const topic = found?.topic;
    const asksMore = WHY.test(said) && (topic ? topic.id === last?.id : !content(said.replace(WHY, "")).size);
    if (asksMore) return goOn() ?? reply("why", moves.why);
    heard.push({ text, said, topic: topic?.id });
    if (grave) {
      const calm = topic?.lines.filter((l) => l.expression !== "happy") ?? [];
      return calm.length ? reply(topic.id, calm, topic.facet_ids) : reply("care", dialogue.replies.care);
    }
    if (BULLIED.test(plain)) return reply("listen", dialogue.replies.listen);
    if (BAD_RESULT.test(plain) && !TROUBLES.has(topic?.id)) return reply("listen", dialogue.replies.listen);
    if (unwell && !topic) return reply("listen", dialogue.replies.listen);
    if (negative && !asksIfAi && !(topic?.ask && QUESTION.test(text))) {
      const calm = found?.share >= CLEAR && !GREETINGS.has(topic.id) ? topic.lines.filter((l) => l.expression !== "happy") : [];
      return calm.length ? reply(topic.id, calm, topic.facet_ids) : reply("listen", dialogue.replies.listen);
    }
    const lines = topic?.ask && QUESTION.test(text) && !ABOUT_SELF.test(text) && !ADVICE.test(said) ? topic.ask : topic?.lines;
    const answer = () => reply(lines === topic.ask ? `${topic.id}?` : topic.id, lines, topic.facet_ids);
    const undecided = undecidedKeys.some((k) => said.includes(k));
    if (topic && undecided) {
      const first = answer();
      return { ...first, utterance: `${first.utterance}${reply("undecided", dialogue.undecided).utterance}` };
    }
    if (undecided) return reply("undecided", dialogue.undecided);
    return topic ? answer() : moveFor(text, said);
  }
}
