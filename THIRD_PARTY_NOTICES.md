# Third-party material

The [MIT license](LICENSE) of this repository covers the code, documentation, character settings and dialogue written for it. The material below comes from others, or was made with their models, and keeps its own terms.

| Material | Where | From | License |
|---|---|---|---|
| Voice models, reading dictionaries, Open JTalk in WebAssembly | `voice/assets/`, `voice/vendor/` | chibi-tts, chibi-yomi, Open JTalk, mecab-naist-jdic, openjtalkjs, Irodori-TTS | Apache-2.0, BSD-3-Clause and MIT. Details and texts: [voice/LICENSES.md](voice/LICENSES.md) |
| Idle and talking motions (`.vrma`) | `packages/avatar-view-vrm/assets/motions/` | Universal Animation Library by Quaternius | CC0 1.0. Details: [motions/README.md](packages/avatar-view-vrm/assets/motions/README.md) |
| 3D base bodies | Not in this repository. `npm run setup:3d` downloads them, and pages built with `--with-3d` contain them | VRoid Studio sample models in [madjin/vrm-samples](https://github.com/madjin/vrm-samples) | CC0 1.0. Evidence: [models.json](packages/avatar-view-vrm/assets/models.json) |
| 3D head model and its predictors | Not in this repository. `packages/avatar-view/tools/head3d/fetch_models.py` downloads them, and the packs it makes contain the fitted head shape | [Google GNM](https://github.com/google/GNM) v4 (GNM Head, GMR, GLR) | Apache-2.0 |
| Models for hair, skin, clothes and depth | Not in this repository, downloaded by the same script. Packs contain only results | MediaPipe multiclass selfie segmentation, Depth Anything V2 Small | Apache-2.0 |
| Models that draw an animal and make it 3D | Not in this repository. The packs made with `packages/avatar-view/tools/splat/` contain only results | [TripoSplat](https://github.com/VAST-AI-Research/TripoSplat) with its image encoder DINOv3; FLUX.2 klein 4B | MIT; DINOv3 License (distributing the weights has its own duties, such as showing "Built with DINOv3"); Apache-2.0 |
| Face painter for photo-like faces | Not in this repository. `packages/avatar-view/tools/photoface/fetch_models.py` downloads the code and weights, and packs contain only the pictures it draws. Its optional InsightFace detector (non-commercial models) is neither downloaded nor used | [LivePortrait](https://github.com/KlingTeam/LivePortrait) | MIT |
| Face landmarks for the same tool | Downloaded by the same script | MediaPipe Face Landmarker | Apache-2.0 |
| Libraries installed by npm | Not in this repository. Built pages contain the ones they use, such as three and @pixiv/three-vrm (MIT) and chibi-runtime (Apache-2.0) | npm | See each package |

## Pictures of the characters

The pictures in `packages/avatar-view/demo/packs/` and `examples/*/illustration.json`, and `examples/cheerful-baker/portrait.jpg`, were generated for this project. They show fictional characters, and no real person or existing character was named or given as a reference. We offer them under the same MIT license as far as we hold rights in them; copyright in generated pictures differs by country.

Tools used to make them, none of which is included here: FLUX.2 klein 4B (Apache-2.0), stable-diffusion.cpp, anime-seg (Apache-2.0), rembg (u2net_human_seg), Real-ESRGAN (BSD-3-Clause) and MediaPipe Face Landmarker. More on each pack: [packages/avatar-view/README.md](packages/avatar-view/README.md).

## Cited work

Papers, web pages and product names mentioned in the documents belong to their owners and are only cited.
