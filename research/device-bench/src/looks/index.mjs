// The looks that can be measured, the plainest first. `create` gets the entry of the same id in looks.json (build.mjs).
export const LOOKS = {
  drawing: () => import("./picture.mjs"),
  photo: () => import("./picture.mjs"),
  model3d: () => import("./vrm.mjs"),
  splats: () => import("./splats.mjs"),
};
