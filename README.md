# Avatar Forge

[personality-insight](https://github.com/saketoshi/personality-insight)の性格データから、会話できるアバター一式を作ります。

## 動かす

Node.js 22以上が必要です。APIキーは要りません。

```sh
npm ci
npm run example
```

`dist/kansai-clerk.html` をブラウザで開くと、見本の「関西弁の店員」と会話できます。端末だけで試すなら次のとおりです。

```sh
node bin/avatar-forge.mjs chat dist/kansai-clerk
```

- [開発計画・実装指示書](docs/IMPLEMENTATION_PLAN.md)
- [OSS・先行研究候補](docs/OSS_RESEARCH.md)
