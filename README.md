# Avatar Forge

[personality-insight](https://github.com/saketoshi/personality-insight)の性格データから、会話できるアバター一式を作ります。

## 動かす

Node.js 22以上が必要です。APIキーは要りません。

```sh
npm ci
npm run example
```

`dist/avatars.html` をブラウザで開くと、見本の3人(関西弁の店員、寡黙な研究者、心配性の世話焼き)と会話できます。`npm run example -- --with-voice` にすると、声のデータ(約10MB)も入り、通信なしで話せます。端末だけで試すなら次のとおりです。

```sh
node bin/avatar-forge.mjs chat dist/kansai-clerk
```

- [開発計画・実装指示書](docs/IMPLEMENTATION_PLAN.md)
- [OSS・先行研究候補](docs/OSS_RESEARCH.md)
