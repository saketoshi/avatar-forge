# avatar-view-vrm

3D（VRM）でアバターを表示する部品です。2Dの `createAvatarView` と同じ形なので、本体側で差し替えられます。

## 動かす

Node.js 22以上が必要です。

```sh
cd packages/avatar-view-vrm
npm ci
node tools/fetch-models.mjs   # CC0の素体を取得して軽量化（初回のみ、ネット接続が必要）
npm run build                 # dist/avatar-view-vrm-demo.html を作る
```

`dist/avatar-view-vrm-demo.html` をブラウザで開くと、試験キャラ3体の表情、身ぶり、口の動きを確認できます。1つのHTMLに全部入っていて、file:// のまま開けます。

`npm run check` は、ヘッドレスChromiumで読み込み、まばたき、表情、口の形、身ぶり、コンソールエラーをPC幅とスマホ幅で確認します。

## 使い方

```js
import { createVrmAvatarView } from "./packages/avatar-view-vrm/src/index.js";

const view = await createVrmAvatarView(container, {
  appearance,          // appearance.json。style の色で髪、目、肌、服を塗り替える
  name,
  vrmData,             // VRMの中身（ArrayBuffer か Uint8Array）。vrmUrl でも可
  framing: "bust",     // face / bust / upper / full
  motion,              // 動きの大きさと速さ。motionFromPersona(persona) で性格から作れる
  animations,          // { idle, talking } に .vrma の中身。なくても手続きの動きで動く
});
view.setState("idle");                 // idle / listening / thinking / speaking
view.setExpression("happy", 0.8);      // neutral / happy / angry / sad / surprised / relaxed / worried
view.playGesture("wave");              // nod / shake / wave / bow / think
view.speak({ text, analyser, durationMs });
view.setViseme({ aa, ih, ou, ee, oh }); // 声の側から口の形が届く間は、これを最優先する
view.stopSpeaking();
view.dispose();
```

WebGLが使えないとき、またはモデルを読めないときは例外を投げます。本体側で2D表示へ切り替えてください。

口の動きは、`setViseme` の値、`analyser` の音量と文字から決めた形、文字だけ、の順に使います。文字だけの場合はかなを母音に直して動かすので、音声と厳密には一致しません。

`appearance.style.accessory` の glasses（眼鏡）、hairclip（髪留め）、bandana（水玉のバンダナ）は、読み込んだモデルの瞳と髪の位置を測って頭に付けます。

`motionFromPersona` は性格の特性（活動性、陽気さ、不安など）から、動きの大きさ、速さ、話すときの手ぶり、視線を落とす頻度、まばたきの頻度を決めます。不明の特性は中間として扱います。

## 素体とライセンス

素体は [madjin/vrm-samples](https://github.com/madjin/vrm-samples) にあるVRoid StudioのCC0サンプルモデルです。取得元のコミット、SHA-256、確認した根拠は `assets/models.json` に記録しています。各VRMファイル内のライセンス欄も CC0、商用可であることを確認しました。モデル本体はgitに入れず、`tools/fetch-models.mjs` が取得します。

`tools/optimize-vrm.mjs` はテクスチャだけを縮めます（1体 約15〜20 MB から 約4.5 MB）。既定のWebP形式はブラウザ表示用です。ほかのVRMアプリへ渡すときは `--format png` を使ってください。

待機と会話の動きは Quaternius の Universal Animation Library（CC0）です。出典は `assets/motions/README.md` にあります。

描画には three（MIT）と @pixiv/three-vrm、@pixiv/three-vrm-animation（MIT）を使っています。

## わかっている制限

- 髪型と服の形は素体のままです。変えられるのは色と小物で、形を変えるには素体を選び直します。
- 素体はVRM 0.xです。three-vrmが1.0の表情名に読み替えるので、1.0のモデルも同じコードで動きます。
- GPUのない環境（ソフトウェア描画）では毎秒10コマ前後です。
