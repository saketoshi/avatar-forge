# avatar-view（2D）

2Dのアバター表示部品です。まばたき、視線、呼吸、表情、口パク、ジェスチャーを付けて動かします。描き方は2つあります。

- **コード描画方式**（既定）: 設定（appearance）からアニメ調のキャラクターをコードだけで描きます。画像素材や外部ライブラリは使いません（Canvas 2D）。髪型、服、小物、顔の型、年齢、体格を設定で変えられ、腕のジェスチャーもできます。
- **生成イラスト方式**（`pack` を渡したとき）: 画像生成モデルで作った立ち絵1枚と、同じ絵の表情差分（目閉じ、口形、喜怒哀驚）を重ねて動かします。絵の質は高い一方、腕は動かず、顔の向きは絵の変形による近似です。

```js
import { createAvatarView } from './src/index.js'; // または dist/avatar-view.js（1ファイル）

const view = await createAvatarView(container, { appearance, name, personality, pack });
// personality: personality-insight の domains。動きの大きさ、速さ、表情の強さが変わる（演出であり心理学的な主張ではない）
// pack: イラストのパック（demo/packs/*.js）。省略するとコード描画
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

## イラストのパックを作る

```sh
python3 tools/build_illust_pack.py demo/packs/hinata.manifest.json -o demo/packs/hinata.js
```

マニフェストに、基準の絵（base）、背景を抜いた絵（cutout）、差分（eyes_closed、mouth_aa/ih/ou/ee/oh、expr_happy/angry/sad/surprised、任意で mouth_closed、eyes_half）のファイル名を書きます。差分は基準の絵と位置がそろっている必要があります。無い差分は省かれ、その表情は変化しません。必要なのは Python の Pillow と numpy だけです。

同梱のパック（ひなた、真木、小春、旧版の店員）は FLUX.2 klein 4B（モデルは Apache-2.0）を stable-diffusion.cpp で動かして生成した架空のキャラクターで、背景の切り抜きは anime-seg（Apache-2.0）です。実在の人物や既存のキャラクターを指定していません。

### 写真調の人物（美咲）

`demo/packs/misaki.js` は同じ仕組みで作った写真調のパックです。FLUX.2 klein 4B で架空の成人の写真風の画像を1枚作り、顔のまわり256×256だけを切り出して目閉じ、口、表情の差分を生成し、明るさを基準にそろえてから目・口・顔の範囲だけを元の画像へ戻しています。背景の切り抜きは rembg の u2net_human_seg です。実在の人物の名前や写真は指定していません。画面に出すときは「AIで作った架空の人物」と分かる表示を付けてください。写真は半透明の重ね合わせが目立つので、頭の動きは小さめが無難です。

### 写真のような立体（photo3d）

`pack.kind` が `photo3d` のパックを渡すと、写真調の画像を浅い立体の顔に貼って動かします（`src/renderer-photo3d/`、WebGL 1、外部ライブラリなし）。生成イラスト方式は絵を切り替えますが、こちらは顔の目印（MediaPipe Face Landmarker の478点）で形と絵の両方を連続して変えるので、口がなめらかに開閉し、首を振ると鼻や頬に奥行きの差が出ます。

```sh
pip install mediapipe scipy pillow numpy
python3 tools/build_photo3d_pack.py demo/packs/misaki.photo3d.manifest.json -o demo/packs/misaki.photo3d.js
npm run build   # dist/avatar-view-photo3d.html（1ファイル）
```

- マニフェストには基準の画像（base）と、同じ顔の差分（aa、oh、ih、blink、happy、sad）を書きます。差分は基準と位置がそろっている必要があります。
- `createAvatarView(container, { pack, framing: 'face' })` で顔のアップになります。`view.renderer.setFraming({ zoom, faceY })` で後から変えられます。
- 写真の背景をそのまま使うので、背景は透明にできません。首の向きは左右10度ほどまでに抑えています。それ以上は髪や耳が平らなことが見えてしまいます。腕のジェスチャーはありません。
- 同梱の美咲は FLUX.2 klein 4B（Apache-2.0）で作った架空の成人で、2倍の高精細化は Real-ESRGAN（BSD-3-Clause）です。画面には「AIで作った架空の人物」と分かる表示を付けてください。

## 構成

- `src/core/controller.js` 動きの計算（まばたき、視線、呼吸、揺れ、表情の補間、口パク、ジェスチャー）。DOMに触れないのでNodeでテストできます。
- `src/core/lipsync.js` 文字からの口形と、AnalyserNodeからの口形。
- `src/renderer2d/` コード描画方式の描画。Poseを絵にするだけです。
- `src/renderer-illust/` 生成イラスト方式の描画。
- `tools/build_illust_pack.py` 立ち絵と差分からパックを作ります。
- 境界の仕様は [CONTRACT.md](CONTRACT.md)。同じ契約の別描画（VRMなど）は `createRenderer` オプションで差し替えられます。

## 限界

- 口パクは近似です。文字からの場合、漢字の読みは分からないので拍数だけ合わせています。
- 顔の向きは疑似的な立体表現で、±20度程度までです。
- 生成イラスト方式は、口形や表情を絵の切り替えで見せるので中間の形がありません。腕のジェスチャーは頭と体の動きだけになります。
- 実機（スマートフォン、Safari、Firefox）では未確認です。ヘッドレスChromiumでのみ確認しています。

## 人形風（3頭身）の描き方

`createAvatarView(container, { look: 'mascot' })`、または見た目の設定に `style.look: 'mascot'` を入れると、点の目と丸い体の人形風で描きます（`src/renderer-mascot/`）。同じ設定（髪、服、小物、色）と同じ動き（表情、口、ジェスチャー）をそのまま使います。デモは人形風が初期表示で、`?anime` でアニメ調になります。

## 絵を差し替える（生成イラスト方式）

`python3 tools/make_pack_from_set.py <フォルダ> <名前の前半> <パック名>` で、`<前半>_基準.png`、`_基準_透過.png`、`_目閉じ.png`、`_口_あ.png` などの一式からパックを作り直します。同じ大きさで画素位置の合った一式に置き換えて実行すれば、口、表情、まばたき、体の揺れ、顔の向きの変化がそのまま動きます。パックに `depth: true` を付けると、頭を縦の帯に分けて中央ほど大きくずらし、顔の向きが変わって見えるようにします（横の髪は遅れて揺れます）。腕と脚を別々に動かす仕組みはまだありません。

## 身ぶりつきのパック（リグ）

`sh tools/rebuild_pack.sh <絵のフォルダ> <名前の前半> <パック名>` で、顔の差分に加えて、体のみの絵、腕（`_腕_左/右.png`、開いた手のひらは `_腕_左/右_手のひら.png`）、斜め向きの頭（`_頭_斜め_左/右.png` と `_目閉じ`、`_口_あ`）を入れたパックを作ります。部品の位置（頭と腕の多角形、肩とひじの点）は `demo/packs/<パック名>.rig.json` に書きます。腕は1枚の絵を細い帯に分けてなめらかに曲げ、頭は縦の帯の変形で少し回り、大きく回るときは斜め向きの絵に切り替わります。`demo/packs/anime` は本体側で首の後ろの髪を足した版（`tools/fill_back_hair.py`）なので、作り直したら同じ処理をしてください。
