// Where to turn, kept here and not in a package: a package may come from someone else, and its lines may name nobody.
const LINES = {
  life: { has: /0120-?279-?338/, text: "もし消えてしまいたいくらいつらいときは、よりそいホットライン、0120-279-338が24時間つながります。今すぐ危ないときは119か110へ。" },
  violence: { has: /110/, text: "今すぐ危ないときは110へ。恋人や家族からの暴力は#8008、子どものことは189で相談できます。" },
  sexual: { has: /#?8891/, text: "性的な被害の相談は、#8891で近くの窓口につながります。" },
  medical: { has: /119/, text: "すぐに119へ電話してください。" },
};

/** The reply with every kind of help it needs named in it, and never with a smile. */
export function withHelp(reply, ...kinds) {
  let utterance = reply.utterance;
  for (const kind of kinds) {
    if (LINES[kind].has.test(utterance)) continue;
    utterance += `${/[。.!?！？…]$/.test(utterance) ? "" : "。"}${LINES[kind].text}`;
  }
  return { ...reply, utterance, expression: reply.expression === "happy" ? "sad" : reply.expression };
}
