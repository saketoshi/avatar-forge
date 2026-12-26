// Where to turn, kept here and not in a package: a package may come from someone else, and its lines may name nobody.
const LINES = {
  life: { has: /0120-?279-?338/, text: "つらい気持ちのことは、よりそいホットライン、0120-279-338が24時間聞いてくれます。今すぐ危ないときは119か110へ。" },
  violence: { has: /(?<!\d)110(?!\d)/, text: "今すぐ危ないときは110へ。" },
  partner: { has: /0120-?279-?889/, text: "恋人や家族からの暴力は、#8008か、24時間つながるDV相談プラス、0120-279-889で相談できます。" }, // #8008 answers only in office hours
  child: { has: /(?<!\d)189(?!\d)/, text: "子どものことは、189で相談できます。" },
  sexual: { has: /(?<!\d)8891(?!\d)/, text: "性的な被害の相談は、#8891で近くの窓口につながります。" },
  medical: { has: /(?<!\d)119(?!\d)/, text: "すぐに119へ電話してください。" },
};

/** Which kinds of help a text already names. */
export const helpIn = (text) => Object.keys(LINES).filter((kind) => LINES[kind].has.test(text));

/** The reply with every kind of help it needs named in it, and never with a smile. */
export function withHelp(reply, ...kinds) {
  let utterance = reply.utterance;
  for (const kind of kinds) {
    if (LINES[kind].has.test(utterance)) continue;
    utterance += `${/[。.!?！？…]$/.test(utterance) ? "" : "。"}${LINES[kind].text}`;
  }
  return { ...reply, utterance, expression: reply.expression === "happy" ? "sad" : reply.expression };
}
