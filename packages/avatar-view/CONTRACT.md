# avatar-view 内部契約（core と renderer の境界）

`core` が毎フレーム「Pose（リグのパラメータ）」を計算し、`renderer` はそれを絵にするだけ。
タイミング、まばたき、視線、表情の補間、口パク、待機動作、ジェスチャーはすべて core の責務。
renderer は Pose に無い動きを勝手に足さない（髪や服の揺れなどの二次的な物理は renderer 側でよい）。

## Renderer インターフェース

```js
// src/renderer2d/index.js, src/renderer-vrm/index.js がそれぞれ export する
export async function createRenderer(container, options) -> Renderer
// options: { appearance, vrmUrl?, pixelRatio?, transparent? }

renderer.render(pose, dt)   // 毎フレーム core から呼ばれる。dt は秒
renderer.resize()           // container のサイズ変更時
renderer.dispose()
renderer.capabilities       // { expressions:[...], gestures:true, kind:'2d'|'vrm' }
```

renderer 自身は requestAnimationFrame を回さない（ループは core が持つ）。

## Pose

`src/core/pose.js` の `neutralPose()` が正本。値はすべて number。

| key | 範囲 | 意味 |
|---|---|---|
| time | 秒 | 開始からの経過 |
| expr.happy / angry / sad / surprised / relaxed | 0..1 | 表情の重み。合計が1を超えることもある |
| mouth.aa / ih / ou / ee / oh | 0..1 | 口形（あ・い・う・え・お） |
| blinkL, blinkR | 0..1 | 0=開、1=閉。L/R はキャラクター自身の左右 |
| gazeX, gazeY | -1..1 | 視線。+X=画面右、+Y=上 |
| head.yaw / pitch / roll | rad | +yaw=画面右を向く、+pitch=うつむく、+roll=画面右へ傾げる |
| body.yaw / lean / roll | rad | 上半身。+lean=前かがみ |
| body.bounce | -1..1 | 上下動。1 で身長の約2% |
| breath | 0..1 | 呼吸（胸・肩の上下） |
| armL, armR | | キャラクター自身の左腕・右腕（armL は画面右側に見える） |
| arm.raise | 0..1 | 0=下ろす、0.5=水平、1=真上 |
| arm.front | 0..1 | 0=体の横、1=体の前へ |
| arm.bend | 0..1 | 肘の曲げ。1 でほぼ折りたたむ |
| arm.swing | -1..1 | 前腕を左右に振る（手を振る用） |
| blush | 0..1 | 頬の赤み |
| sweat | 0..1 | 汗マーク等の漫符（2D向け。VRMは無視可） |
| sparkle | 0..1 | 目の輝き強調（2D向け） |

## Appearance

`src/core/appearance.js` の `normalizeAppearance()` が欠損を既定値で埋める。renderer は正規化後だけを受け取る。

```jsonc
{
  "name": "表示名",
  "style": "anime",
  "skin": "#f7dcc9",
  "hair": { "color": "#4a332b", "highlight": "#7a5a4b", "style": "bob|long|short|ponytail|twintails", "bangs": "straight|side|parted" },
  "eyes": { "color": "#7a4a2a", "shape": "round|tsurime|tareme" },
  "outfit": { "type": "apron|hoodie|blazer|tshirt|kimono", "primary": "#e8743b", "secondary": "#fff4e6", "accent": "#2f5d8a" },
  "accessories": ["glasses", "hairpin", "headband", "ribbon"],
  "background": { "top": "#fff1dc", "bottom": "#ffd9b0", "accent": "#ffb36b" },
  "vrm": { "url": "assets/vrm/VRM1_Constraint_Twist_Sample.vrm" }
}
```
