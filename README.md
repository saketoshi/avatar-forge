# Avatar Forge

[personality-insight](https://github.com/saketoshi/personality-insight)の性格データから、話して動くアバターを作ります。見本は、関西弁の店員、寡黙な研究者、心配性の世話焼きの3人です。

## 動かす

Node.js 22以上が必要です。APIキーは要りません。

```sh
npm ci
npm run example
```

できた `dist/avatars.html` をブラウザで開くと会話できます。

| 付けるもの | 中身 | ページの大きさ |
|---|---|---|
| なし | 2Dの姿、台本の返事 | 約1 MB |
| `-- --with-voice` | 声。通信なしで話す | 約19 MB |
| `-- --with-voice --with-3d` | 声と3Dの姿。先に `npm run setup:3d` | 約39 MB |

台本は決まったセリフから選ぶので、知らない話題には弱いです。ページの「設定」から、Claude(自分のAPIキー)か、パソコンの中のAI(Ollamaなど)につなぐと、AIが返事を考えます。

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
- [品質の自動確認](qa/README.md)
- [開発計画](docs/IMPLEMENTATION_PLAN.md)と[OSSの候補](docs/OSS_RESEARCH.md)
