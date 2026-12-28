// gsplat-flame-avatar-renderer 1.4.0 does more for each pixel of each splat than the picture needs, and a phone spends most of a frame there.
// - It looks up in the pixel whether the splat belongs to an iris, in about 200 comparisons. That is known for each splat beforehand.
// - It paints every splat out to the same distance. A faint one is invisible long before that, and those pixels are thrown away.
// The picture stays the same.

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// How far shut the lid is when it begins to cover a part of the iris, and when it has: the library's numbers.
const COVERED = { _iris_north: [0, 0.25], _iris_south: [0.65, 0.9], _iris: [0.45, 0.65] };

/** [[splat, "Left" or "Right", from, to], ...]. A splat named both as a whole iris and as a part of it counts as the part. */
export function irisSplats(config) {
  const found = new Map();
  for (const side of ["right", "left"]) for (const [part, [from, to]] of Object.entries(COVERED)) for (const [first, last] of config?.[side + part] ?? []) {
    for (let i = first; i <= last; i++) if (!found.has(i)) found.set(i, [i, side === "left" ? "Left" : "Right", from, to]);
  }
  return [...found.values()];
}

const FRAGMENT = `
  precision mediump float;
  varying vec4 vColor;
  varying vec2 vPosition;
  void main() {
    float opacity = exp(-0.5 * dot(vPosition, vPosition)) * vColor.a;
    if (opacity < 1.0 / 255.0) discard;
    gl_FragColor = vec4(vColor.rgb, opacity);
  }`;

/** Takes the painting over from the shader of `r`, a loaded GaussianSplatRenderer. */
export function paintLighter(r) {
  const { viewer } = r, { splatMesh } = viewer, { material } = splatMesh;
  const start = "vec2 ndcOffset = vec2(vPosition.x";
  if (material.vertexShader.split(start).length !== 2) throw new Error("the splat shader has changed; check splat-paint.mjs");
  material.vertexShader = material.vertexShader.replace(start, `vPosition *= min(1.0, sqrt(max(0.0, 2.0 * log(255.0 * vColor.a))) / sqrt8); // no farther than it can be seen\n${start}`);
  material.fragmentShader = FRAGMENT;
  material.needsUpdate = true;

  // The colours go to the GPU every frame with the positions, so a covered iris can fade there.
  const { colors } = splatMesh.splatDataTextures.baseData, iris = irisSplats(viewer.irisOcclusionConfig ?? r.irisOcclusionConfig).map((s) => [...s, colors[s[0] * 4 + 3]]);
  const own = viewer.runMorphUpdate.bind(viewer);
  viewer.runMorphUpdate = () => {
    for (const [i, side, from, to, alpha] of iris) colors[i * 4 + 3] = alpha * (1 - smoothstep(from, to, splatMesh.bsWeight?.[`eyeBlink${side}`] ?? 0));
    own();
  };
  return iris.length;
}
