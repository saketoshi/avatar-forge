# 品質の自動確認

アバターのページを新旧2つ並べ、1回の実行で複数の無料ツールにかけて、良くなった所と悪くなった所を報告します。

```sh
cd qa
npm ci
node run.mjs --old main            # いま手元にあるコードを main と比べる
node run.mjs --old 前.html --new 後.html
node run.mjs --views 2d,doll       # 最初の表示のほかの見た目も調べる
```

結果は `out/latest/report.html`(画面写真つき)、`summary.md`、`result.json`、`replies.md`(同じ台本への全キャラの返事)に出ます。
終了コードは、新しい問題がなければ0、あれば1、検査を動かせなければ2です。

| 見るもの | 道具 |
|---|---|
| 画面5種と表情の新旧差分、頭が隠れていないか、表情の見分け、動いているか | Playwright、pixelmatch |
| 会話台本、割り込み、長文、タグ入力、上限、キーボード操作、外部通信、エラー | Playwright |
| 起動時間、fps、メモリ、低速スマホでの表示速度 | Playwright、Lighthouse |
| アクセシビリティ | axe-core、Lighthouse |
| HTMLの文法、パッケージ検証、鍵や根拠原文の混入 | html-validate、avatar-forge validate |
| 声の無音、音割れ、音量、速さ、読み誤り | ffmpeg、chibi-asr、pyopenjtalk-plus |

## 声の確認

声が出るか、音割れや無音がないかは、いつでも調べます。

読み誤りを調べるには、chibi-asr の `chibi-asr-int8.gguf`(30MB、Hugging Faceの `simulacra-inc/chibi-asr`)と `pip install pyopenjtalk-plus` が要ります。ファイルの場所を `--asr-model` で渡すか、SHA-256を名前にして `.cache/` に置いてください。なければ「未確認」になります。

録音済みの声は、`[{"file","text"}]` の `lines.json` と一緒にフォルダに入れ、`--audio-new` で渡せます。

読み誤りの率は目安です。聞き取りの間違いと、正解の読みの間違い(「急がんで」を「キュウガンデ」とするなど、方言に多い)も数に入ります。版どうしの比較に使い、絶対値では判断しないでください。

## 判定

「不合格」は単独で直すべきもの、「悪化」は前の版より悪いものです。計測の揺れは `lib/metrics.mjs` の許容幅で吸収します。前の版にもあった不合格は「前から」と表示し、終了コードには数えません。

自然さ、性格らしさ、絵の良し悪しは判断しません。

`npm test` は、見本のページをわざと壊し、それぞれの検査が気づくかを確かめます。
