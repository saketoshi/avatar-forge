// gsplat-flame-avatar-renderer 1.4.0 works out the face in its vertex shader: every corner of every splat reads all 52 face shapes from
// a texture of 134 MB, though only a few shapes are in use at a time. This does it here instead, once for each splat and only for the
// shapes in use. The renderer sends the positions of the splats to the GPU every frame anyway.

/** Adds the shapes in use to the resting positions. `shapes` holds what each adds, by index; `weights` has one number for each. */
export function morph(out, rest, shapes, weights) {
  out.set(rest);
  for (let s = 0; s < shapes.length; s++) {
    const w = weights[s], shape = shapes[s];
    if (w) for (let i = 0; i < out.length; i++) out[i] += w * shape[i];
  }
  return out;
}

/** Takes the face over from the shader of `r`, a loaded GaussianSplatRenderer, and gives its big texture back. */
export function morphHere(r) {
  const { viewer } = r, { splatMesh } = viewer, mesh = viewer.avatarMesh, { geometry, morphTargetDictionary: index } = mesh;
  const shapes = geometry.morphAttributes.position.map((a) => a.array), weights = new Float32Array(shapes.length);
  const position = geometry.attributes.position, rest = position.array.slice();
  const { uniforms } = splatMesh.material, big = splatMesh.splatDataTextures.flameModel;

  const own = viewer.runMorphUpdate.bind(viewer);
  viewer.runMorphUpdate = () => {
    weights.fill(0);
    for (const [name, w] of Object.entries(splatMesh.bsWeight ?? {})) if (index[name] !== undefined) weights[index[name]] = w;
    morph(position.array, rest, shapes, weights);
    own();
  };
  uniforms.bsCount.value = 0; // the shader's loop over the shapes ends before it starts
  big.texture.dispose();      // the texture leaves the GPU; one texel stands in for it
  big.texture.image = { data: new Uint32Array(4), width: 1, height: 1 };
  big.texture.needsUpdate = true;
  big.data = big.texture.image.data;
  splatMesh.splatDataTextures.baseData.flameModelPos = null;
}
