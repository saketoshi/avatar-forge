# Avatar Forge

[personality-insight](https://github.com/saketoshi/personality-insight)の性格データから、話して動くアバターを作ります。見本は、明るい店員、寡黙な研究者、心配性の世話焼き、ぶっきらぼうな自転車屋の4人です。

## 動かす

Node.js 22以上が必要です。APIキーは要りません。

```sh
npm ci
npm run example
```

できた `dist/avatars.html` をブラウザで開くと会話できます。

| 付けるもの | 中身 | ページの大きさ |
|---|---|---|
| なし | 2Dの姿、台本の返事 | 約2 MB |
| `-- --with-voice` | 声。通信なしで話す | 約16 MB |
| `-- --with-voice --with-3d` | 声と、3Dと人形の姿。先に `npm run setup:3d` | 約23 MB |

台本は決まったセリフから選ぶので、知らない話題には弱いです。ページの「設定」から、Claude(自分のAPIキー)か、パソコンの中のAI(Ollamaなど)につなぐと、AIが返事を考えます。

llama.cppの`llama-server`を使うときは、`--reasoning-budget 0`を付けて起動してください。考え込んで返事が遅れるのを防げます(Gemma 4 E2Bでの測定では、最も遅い返事が約29秒から約8秒になりました)。

## 新しいアバターを作る

Claude Codeなどで [skills/avatar-builder](skills/avatar-builder/SKILL.md) を読ませ、「無口な図書館司書のアバターを作って」のように頼みます。手で作る場合は、性格データと `design.json` を渡します。

```sh
node bin/avatar-forge.mjs build 性格.json design.json --out dist/名前
node bin/avatar-forge.mjs demo dist/名前 --out dist/名前.html
```

## 部品

- [声](voice/README.md)と[その利用条件](voice/LICENSES.md)
- [2Dの姿](packages/avatar-view/README.md)
- [3Dの姿](packages/avatar-view-vrm/README.md)
- [立体の人形](packages/avatar-view-doll/README.md)
- [品質の自動確認](qa/README.md)

## 計画

- [2040年の長期ビジョン](VISION_2040.md)
- [全体ロードマップとリポジトリの責務](PORTFOLIO_ROADMAP.md)
- [Avatar Genomeの研究ロードマップ](GENOME_RESEARCH_ROADMAP.md)
- [Avatar Forgeの開発計画・実装指示書](IMPLEMENTATION_PLAN.md)
- [OSS・先行研究候補](OSS_RESEARCH.md)
- [初期の引き継ぎ資料(保管用)](planning/handoffs/)

### 関連リポジトリ

- [avatar-genome](https://github.com/saketoshi/avatar-genome) — [研究・開発指示書](https://github.com/saketoshi/avatar-genome/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-runtime](https://github.com/saketoshi/avatar-runtime) — [研究・開発指示書](https://github.com/saketoshi/avatar-runtime/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-world](https://github.com/saketoshi/avatar-world) — [研究・開発指示書](https://github.com/saketoshi/avatar-world/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-protocol](https://github.com/saketoshi/avatar-protocol) — [研究・開発指示書](https://github.com/saketoshi/avatar-protocol/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-market](https://github.com/saketoshi/avatar-market) — [研究・開発指示書](https://github.com/saketoshi/avatar-market/blob/main/IMPLEMENTATION_PLAN.md)

本人の同意がある自己理解か、架空の人物、許諾のある素材だけに使ってください。
