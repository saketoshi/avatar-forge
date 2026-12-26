# avatar-view（2D）

設定（appearance）から、アニメ調のキャラクターをコードだけで描き、まばたき、視線、呼吸、表情、口パク、ジェスチャーを付けて動かす表示部品です。画像素材や外部ライブラリは使っていません（Canvas 2D）。

```js
import { createAvatarView } from './src/index.js'; // または dist/avatar-view.js（1ファイル）

const view = await createAvatarView(container, { appearance, name });
view.setState('idle' | 'listening' | 'thinking' | 'speaking');
view.setExpression('neutral' | 'happy' | 'angry' | 'sad' | 'surprised' | 'relaxed' | 'worried', 0..1);
view.playGesture('nod' | 'shake' | 'tilt' | 'bow' | 'wave' | 'think' | 'shrug' | 'cheer');
view.speak({ text, analyser, durationMs }); // analyser があれば音量、なければ文字のかなから口を動かす
view.setViseme({ aa, ih, ou, ee, oh });     // 音素由来の口形。届いている間は最優先
view.stopSpeaking();
view.lookAt(x, y); view.wink('L' | 'R');
view.dispose();
```

- `container` は幅と高さが決まっている要素にしてください。
- `appearance` は avatar-forge の `schemas/appearance.schema.json`（`style` を持つ形）と、このパッケージの形（[CONTRACT.md](CONTRACT.md)）の両方を受け取ります。
- `fetch` は使いません。`file://` で開けます。
- `autoStart: false` で `view.step(dt)` を自分で呼べます（テストや録画用）。`seed` で乱数を固定できます。

## 試す

```sh
npm install
npm run build   # dist/avatar-view-demo.html（1ファイル、ダブルクリックで開ける）
npm run serve   # http://127.0.0.1:5173/demo/
npm test
```

## 構成

- `src/core/controller.js` 動きの計算（まばたき、視線、呼吸、揺れ、表情の補間、口パク、ジェスチャー）。DOMに触れないのでNodeでテストできます。
- `src/core/lipsync.js` 文字からの口形と、AnalyserNodeからの口形。
- `src/renderer2d/` Canvasでの描画。Poseを絵にするだけです。
- 境界の仕様は [CONTRACT.md](CONTRACT.md)。同じ契約の別描画（VRMなど）は `createRenderer` オプションで差し替えられます。

## 限界

- 口パクは近似です。文字からの場合、漢字の読みは分からないので拍数だけ合わせています。
- 顔の向きは疑似的な立体表現で、±20度程度までです。
- 実機（スマートフォン、Safari、Firefox）では未確認です。ヘッドレスChromiumでのみ確認しています。
