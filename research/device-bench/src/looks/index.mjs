// The looks that can be measured, the plainest first. `create` gets the entry of the same id in looks.json (build.mjs).
export const LOOKS = {
  drawing: () => import("./picture.mjs"),
  photo: () => import("./picture.mjs"),
  model3d: () => import("./vrm.mjs"),
  splats: () => import("./splats.mjs"),      // as the library draws it
  splatsLight: () => import("./splats.mjs"), // the face worked out by the page: splat-morphs.mjs
  splatsLight2: () => import("./splats.mjs"), // and with at most two pixels to a point
  splatsLight1: () => import("./splats.mjs"), // with one, to tell the cost of the pixels from the rest
};
