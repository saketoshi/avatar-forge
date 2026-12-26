// Two-tone cel shading with a shadow colour of its own for each part, instead of one grey multiplied over everything:
// skin can shade towards a warm pink, hair towards a deeper tone of itself.
import * as THREE from "three";

const ramps = new Map();

/** The usual cel shadow of a colour: darker, a little more saturated, hue pulled slightly towards the cool side. */
export function shadeOf(color, { darken = 0.74, saturate = 1.18, hueShift = -0.012 } = {}) {
  const hsl = {};
  new THREE.Color(color).getHSL(hsl, THREE.SRGBColorSpace);
  return new THREE.Color().setHSL((hsl.h + hueShift + 1) % 1, Math.min(1, hsl.s * saturate), hsl.l * darken, THREE.SRGBColorSpace);
}

/** A two-step ramp whose dark step turns `color` into `shade` exactly; the edge between the steps stays crisp. */
export function shadeRamp(color, shade) {
  const lit = new THREE.Color(color), dark = new THREE.Color(shade);
  // the ramp multiplies the lit colour in linear light, so the dark step is the ratio of the two there
  const step = ["r", "g", "b"].map((k) => Math.round(255 * Math.min(1, dark[k] / Math.max(lit[k], 1e-4))));
  const key = step.join(",");
  if (!ramps.has(key)) {
    const ramp = new THREE.DataTexture(new Uint8Array([...step, 255, 255, 255, 255, 255]), 2, 1, THREE.RGBAFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
    ramps.set(key, ramp);
  }
  return ramps.get(key);
}

/**
 * @param {THREE.ColorRepresentation} color the lit colour
 * @param {{shade?: THREE.ColorRepresentation | "auto", gradientMap?: THREE.Texture}} [options] `shade`: the shadow colour,
 *   or "auto" for `shadeOf(color)`; without it the given `gradientMap` is used as before. Other keys go to the material.
 */
export function toonMaterial(color, { shade, gradientMap, ...rest } = {}) {
  const ramp = shade ? shadeRamp(color, shade === "auto" ? shadeOf(color) : shade) : gradientMap;
  return new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...rest });
}
