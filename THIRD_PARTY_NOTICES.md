# Third-party material

The [MIT license](LICENSE) of this repository covers the code, documentation, character settings and dialogue written for it. The material below comes from others, or was made with their models, and keeps its own terms.

| Material | Where | From | License |
|---|---|---|---|
| Voice models, reading dictionaries, Open JTalk in WebAssembly | `voice/assets/`, `voice/vendor/` | chibi-tts, chibi-yomi, Open JTalk, mecab-naist-jdic, openjtalkjs, Irodori-TTS | Apache-2.0, BSD-3-Clause and MIT. Details and texts: [voice/LICENSES.md](voice/LICENSES.md) |
| Idle and talking motions (`.vrma`) | `packages/avatar-view-vrm/assets/motions/` | Universal Animation Library by Quaternius | CC0 1.0. Details: [motions/README.md](packages/avatar-view-vrm/assets/motions/README.md) |
| 3D base bodies | Not in this repository. `npm run setup:3d` downloads them, and pages built with `--with-3d` contain them | VRoid Studio sample models in [madjin/vrm-samples](https://github.com/madjin/vrm-samples) | CC0 1.0. Evidence: [models.json](packages/avatar-view-vrm/assets/models.json) |
| Libraries installed by npm | Not in this repository. Built pages contain the ones they use, such as three and @pixiv/three-vrm (MIT) and chibi-runtime (Apache-2.0) | npm | See each package |

## Pictures of the characters

The pictures in `packages/avatar-view/demo/packs/` and `examples/*/illustration.json` were generated for this project. They show fictional characters, and no real person or existing character was named or given as a reference. We offer them under the same MIT license as far as we hold rights in them; copyright in generated pictures differs by country.

Tools used to make them, none of which is included here: FLUX.2 klein 4B (Apache-2.0), stable-diffusion.cpp, anime-seg (Apache-2.0), rembg (u2net_human_seg), Real-ESRGAN (BSD-3-Clause) and MediaPipe Face Landmarker. More on each pack: [packages/avatar-view/README.md](packages/avatar-view/README.md).

## Cited work

Papers, web pages and product names mentioned in the documents belong to their owners and are only cited.
