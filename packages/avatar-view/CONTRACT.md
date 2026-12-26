# avatar-view internal contract (boundary between core and renderer)

Every frame `core` computes a "Pose (rig parameters)", and `renderer` only turns it into a picture.
Timing, blinking, gaze, interpolation of expressions, lip sync, idle motion and gestures are all the responsibility of core.
A renderer does not add movement of its own that is not in the Pose (secondary physics such as swaying hair and clothes may be on the renderer side).

## Renderer interface

```js
// exported by src/renderer2d/index.js and src/renderer-vrm/index.js
export async function createRenderer(container, options) -> Renderer
// options: { appearance, vrmUrl?, pixelRatio?, transparent? }

renderer.render(pose, dt)   // called by core every frame. dt is in seconds
renderer.resize()           // when the size of container changes
renderer.dispose()
renderer.capabilities       // { expressions:[...], gestures:true, kind:'2d'|'vrm' }
```

A renderer does not run requestAnimationFrame itself (core owns the loop).

## Pose

`neutralPose()` in `src/core/pose.js` is authoritative. All values are numbers.

| key | Range | Meaning |
|---|---|---|
| time | seconds | Time since the start |
| expr.happy / angry / sad / surprised / relaxed | 0..1 | Weight of the expression. The sum may exceed 1 |
| mouth.aa / ih / ou / ee / oh | 0..1 | Mouth shape (a, i, u, e, o) |
| blinkL, blinkR | 0..1 | 0=open, 1=closed. L/R are the character's own left and right |
| gazeX, gazeY | -1..1 | Gaze. +X=right of the screen, +Y=up |
| head.yaw / pitch / roll | rad | +yaw=faces right of the screen, +pitch=looks down, +roll=tilts to the right of the screen |
| body.yaw / lean / roll | rad | Upper body. +lean=bends forward |
| body.bounce | -1..1 | Up and down movement. 1 is about 2% of the height |
| breath | 0..1 | Breathing (chest and shoulders rise and fall) |
| armL, armR | | The character's own left and right arm (armL appears on the right of the screen) |
| arm.raise | 0..1 | 0=down, 0.5=horizontal, 1=straight up |
| arm.front | 0..1 | 0=at the side of the body, 1=in front of the body |
| arm.bend | 0..1 | Bend of the elbow. 1 is almost folded |
| arm.swing | -1..1 | Swings the forearm left and right (for waving) |
| blush | 0..1 | Redness of the cheeks |
| sweat | 0..1 | Manga symbols such as a sweat drop (for 2D; VRM may ignore it) |
| sparkle | 0..1 | Emphasis on the shine of the eyes (for 2D) |

## Appearance

`normalizeAppearance()` in `src/core/appearance.js` fills in missing values with defaults. A renderer receives only the normalized form.

```jsonc
{
  "name": "display name",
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
