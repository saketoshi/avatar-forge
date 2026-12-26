# avatar-view-vrm

A component that shows the avatar in 3D (VRM). It has the same form as the 2D `createAvatarView`, so the main program can swap it in.

## Run it

You need Node.js 22 or later.

```sh
cd packages/avatar-view-vrm
npm ci
node tools/fetch-models.mjs   # fetch the CC0 base bodies and make them lighter (first time only, needs a network)
npm run build                 # makes dist/avatar-view-vrm-demo.html
```

Open `dist/avatar-view-vrm-demo.html` in a browser to check the expressions, gestures and mouth movement of 3 test characters. Everything is in one HTML file, and it opens from file:// as it is.

`npm run check` uses headless Chromium to check loading, blinking, expressions, mouth shapes, gestures and console errors at PC and phone width.

## Use

```js
import { createVrmAvatarView } from "./packages/avatar-view-vrm/src/index.js";

const view = await createVrmAvatarView(container, {
  appearance,          // appearance.json. The colors in style repaint hair, eyes, skin and clothes
  name,
  vrmData,             // content of the VRM (ArrayBuffer or Uint8Array). vrmUrl also works
  framing: "bust",     // face / bust / upper / full
  motion,              // size and speed of movement. motionFromPersona(persona) makes it from the personality
  animations,          // content of .vrma files as { idle, talking }. Without them it moves procedurally
});
view.setState("idle");                 // idle / listening / thinking / speaking
view.setExpression("happy", 0.8);      // neutral / happy / angry / sad / surprised / relaxed / worried
view.playGesture("wave");              // nod / shake / wave / bow / think
view.speak({ text, analyser, durationMs });
view.setViseme({ aa, ih, ou, ee, oh }); // while mouth shapes arrive from the voice, these take priority
view.stopSpeaking();
view.dispose();
```

It throws when WebGL is not available or the model cannot be read. The main program should then switch to the 2D view.

Mouth movement uses, in this order, the values of `setViseme`, the shape decided from the loudness of `analyser` and the text, and the text alone. With text alone, kana are turned into vowels, so it does not match the voice exactly.

glasses, hairclip and bandana (with polka dots) in `appearance.style.accessory` are attached to the head by measuring where the eyes and hair of the loaded model are.

`motionFromPersona` decides the size and speed of movement, hand gestures when speaking, how often the gaze drops and how often it blinks from personality traits (activity, cheerfulness, anxiety and so on). Unknown traits are treated as middle.

## Base bodies and licenses

The base bodies are the CC0 sample models of VRoid Studio found in [madjin/vrm-samples](https://github.com/madjin/vrm-samples). The source commit, SHA-256 and the evidence checked are recorded in `assets/models.json`. We also confirmed that the license fields inside each VRM file say CC0 and commercial use allowed. The models themselves are not put into git; `tools/fetch-models.mjs` fetches them.

`tools/optimize-vrm.mjs` shrinks only the textures (from about 15–20 MB to about 4.5 MB per body). The default WebP format is for display in browsers. Use `--format png` when passing a model to another VRM app.

The idle and talking motions are from the Universal Animation Library by Quaternius (CC0). The source is in `assets/motions/README.md`.

Rendering uses three (MIT), @pixiv/three-vrm and @pixiv/three-vrm-animation (MIT).

## Known limits

- Hair and clothes keep the shape of the base body. Only colors and accessories can be changed; to change the shape, choose another base body.
- The base bodies are VRM 0.x. three-vrm maps the names to the expression names of 1.0, so 1.0 models work with the same code.
- Without a GPU (software rendering) it runs at around 10 frames per second.
