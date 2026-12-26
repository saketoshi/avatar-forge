---
name: avatar-builder
description: Use when someone wants a talking avatar or character made from a personality, a character description, or a personality-insight profile.
---

# avatar-builder

性格の判断は personality-insight が行い、名前、外見、声、会話はあなたが書く。コードがそれを検査して、会話できるパッケージにまとめる。

## 手順

1. **性格データを用意する。** personality-insight の出力JSON(0.3.x か 0.4.x)があればそれを使う。「明るい関西弁の店員」のような指定だけなら、その文と、あなたが補った設定を personality-insight の入力形式に書き、skillに判断させる。補った設定の origin は `assumed` にする。
2. **対象を確かめる。** 本人か架空の人物だけを扱う。実在の第三者や、既存作品のキャラクターの名前・外見・セリフは使わない。
3. **`design.json` を書く。** 形は [design.schema.json](../../schemas/design.schema.json)、手本は [kansai-clerk](../../examples/kansai-clerk/design.json)。声の種類は [voice/voices.mjs](../../voice/voices.mjs) にある。会話の書き方は [references/dialogue.md](references/dialogue.md) を先に読む。AIに渡る指示文には、利用者の依頼文と話し方だけが入り、性格の一覧は入らない。声の調子、崩し方、話の広げ方を `speech.notes` に2〜3行で書き、弱いAIでも人柄が出るようにする。利用者が決めた項目の origin は `user`、あなたの案は `ai_proposal`。
4. **組み立てて検査する。** リポジトリの最上位で実行する。

   ```sh
   node bin/avatar-forge.mjs build 性格.json design.json --out dist/名前
   node bin/avatar-forge.mjs validate dist/名前
   ```

5. **話して直す。** まず `chat dist/名前 --say "..." --say "..."` に、互いに無関係な発言を40〜60個まとめて流し、外れた話題を直す。次に、12手の会話を先に全部決めてから流して測る。質問に答えた返事、発言を受けた返事だけを当たりと数える。
6. **ページにする。** `demo dist/名前 --out dist/名前.html`。`--with-voice` で声、`--with-3d` で3Dが入る(3Dは先に `npm run setup:3d`)。ブラウザで開いて返事と表情を確かめる。
7. **確認してもらう。** build が表示した「確認待ちの項目」と、作った物を利用者に見せる。了承を得たら `--approved` を付けて作り直す。了承なしに付けない。人に渡す時は `export --public`。

## 守ること

- 性格データで `unknown` の特性を、会話や外見の根拠に使わない。年齢、家族、過去を作らない。
- 年配の人や体格は `style` の `age`、`build`、`presentation`、`facialHair` で描く([bike-shop](../../examples/bike-shop/design.json) が手本)。3Dの素体は若い人だけなので、`age` が `elder` の人物は2Dだけになる。絵を用意できるなら `build --illustration` で渡す。
- 性格から外見を導いたと言わない。外見は案として示す。
- 証拠の原文は `<出力先>.private/` に分かれる。共有しない。
- 実行していないこと(3D、声、AI接続)を、できたと報告しない。

作業は、検査に通り、新しい会話で半分以上が当たり、確認待ちの項目を利用者に伝えたところで終わる。台本は半分ほどで頭打ちになる。それ以上は語を足し続けず、AIにつなぐよう勧める。
