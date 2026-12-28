# Device bench

A page that shows whether a phone can run a talking avatar. It shows each look in turn, lets it speak lines made on the spot by
[`voice/`](../../voice/README.md), and reports how it went, in Japanese or English. It is a research tool, not part of the product.

```sh
npm ci && npm run setup:3d                              # setup:3d only for the 3D anime model
node research/device-bench/build.mjs                    # writes dist/device-bench/
python3 -m http.server 8000 -d dist/device-bench        # on a phone, serve it over https
```

`?seconds=10` shortens every look and `?looks=drawing,photo` picks some, for trying the page itself.

## What is measured

| Number | How | Provisional target |
|---|---|---|
| Frames a second | Gaps between the page's animation frames, time in other apps left out. Also every 10 s, idle and talking apart, and in the slowest seconds | 30 on average |
| Voice starts after | From handing over the finished text to the first sound, each line made anew. The browser's own output delay is added where it tells it | 1.0 s, slowest line |
| Voice stops after | From `stop()` in mid-sound until the signal is silent, plus the same delay | 0.2 s, slowest stop |
| Ran to the end | See below. The long run takes 10 minutes and speaks throughout | no crash |
| Voice memory | The size of the WebAssembly memory in the voice worker | none |

The short run gives each look a minute. The long one keeps to a single look, so that heat shows in the 10-second rates.

## What a page cannot see

- **Total memory.** Safari has no way to ask for it: `measureUserAgentSpecificMemory()` is
  [not supported there](https://web-platform-dx.github.io/web-features-explorer/features/measure-memory). The voice's memory is only a
  part. For the total, attach the phone to a Mac and use Web Inspector or Instruments.
- **Why a page was closed.** The page writes down every 2 seconds how far it is. If it opens again and finds a run that was in front and
  never ended, it reports a crash. Memory is the usual reason, but that is an inference. A run that ended behind another app is not counted.
- **Temperature.** Only its effect on the frame rate shows.
- **How it looks and sounds.** A person has to judge that.
- **A native app.** These are Safari's numbers. A web view inside an app can have other limits.

## Reading the results

- Low Power Mode [holds animation to about 30 frames a second](https://motion.dev/magazine/when-browsers-throttle-requestanimationframe). The
  page measures the empty screen first (`screenFps`). When it is that slow, the page waits before the first look until the mode is off or
  the person chooses to measure anyway.
- The 3D anime model draws fewer pixels when it falls behind, so read its frame rate with `lowestResolutionScale`.
- `drawn` counts the frames that the avatar drew. If it is below `frames`, the report shows the avatar's own rate.
- The page asks for the `playback` audio session, because by default
  [the ringer switch silences Web Audio](https://bugs.webkit.org/show_bug.cgi?id=237322) on an iPhone.
- Inside another page's frame, as on claude.ai, the page may not keep the screen on (`screenOn: false`). Turn off Auto-Lock for the long run.
- A new phone that passes says nothing about an older one. The target is for the oldest phone to be supported.

## The photoreal head

The fourth look is a head of Gaussian splats made with [LAM](https://github.com/aigc3d/LAM). It is not in this repository, because the
terms of the LAM-20K weights are stated differently on GitHub (CC BY-NC 4.0) and on
[Hugging Face](https://huggingface.co/3DAIGC/LAM-20K/discussions/2) (CC BY 4.0). Without it the page measures the other looks.
`--splats <folder>` adds one for evaluation: `renderer.js` (exports `GaussianSplatRenderer` from
`@myned-ai/gsplat-flame-avatar-renderer` 1.4.0 and `JSZip`), and `skin.json`, `animation.json` and `gaussians.json`, each
`{"files": {name: base64}}`.

On an iPhone 17 Pro (Claude app, 2026-12-27) the library drew this head at a steady 15 frames a second at 1206 × 1761 pixels, while the
other three looks held 60. Two costs stand out in the library. Its vertex shader reads all 52 face shapes for every corner of every
splat, from a texture of 134 MB (4096 × 2048 texels of 16 bytes). And it draws at the full sharpness of the screen. `splatsLight` works
the face out on the CPU instead (`src/looks/splat-morphs.mjs`) and gives the texture back; its picture differs from the library's by at
most 1 of 255 in a pixel. `splatsLight2` and `splatsLight1` also draw at 2 and 1 pixels to a point, which tells the cost of the pixels from
the rest.

With only that change (2026-12-28, most likely in Low Power Mode: the empty screen gave 30) the phone drew 11, 22 and 30 frames a second at
3, 2 and 1 pixels to a point; the last is the cap of that mode. A straight line through the frame times of the first two gives about 10 ms
a frame that do not depend on the pixels and 80 ms that do. So the pixels were the cost. The library asks about 200 questions in each pixel of each splat to
find out whether it belongs to an iris, and paints faint splats as far out as strong ones. `src/looks/splat-paint.mjs` answers the first
once for each splat and paints no farther than a splat can be seen. All the `splatsLight` looks now use it. In Chromium with a software GPU at 320 × 430
a frame takes 65 to 88 ms instead of 374 to 474. Against the library's picture, the largest difference in a pixel is 2 of 255
with open eyes and 24 with shut ones, there in 188 values of the 412,800 by more than 2; side by side the two look the same. How fast it is on
the phone is not known yet.

`--looks splatsLight,splatsLight2` builds a page with only those looks.

## Files

`build.mjs` builds the page. In `src/`, `bench.mjs` runs it, `metrics.mjs` counts and judges (tested in `tests/device-bench.test.mjs`),
`journal.mjs` keeps a run through a crash, and `looks/` has one adapter for each way of drawing. To measure another look, add an adapter
that returns `setState`, `setExpression`, `setViseme`, `playGesture`, `speak`, `stopSpeaking`, `draws`, `notes` and `dispose`, name it
in `looks/index.mjs` and `strings.mjs`, and give it its entry in `build.mjs`.
