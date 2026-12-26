// Recolours the textures of a VRoid-style model so one base model can follow appearance.json.
// Textures are repainted once at load time (luminance kept, hue replaced); nothing runs per frame.
import * as THREE from "three";

const hex = (value) => {
  const n = parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const luminance = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

// Which appearance colour drives which material. Names follow VRoid Studio exports.
const RULES = [
  { key: "hair", test: /HAIR/i, mode: "replace" },
  { key: "brow", test: /FaceBrow/i, mode: "replace" },
  { key: "eyes", test: /EyeIris/i, mode: "replace" },
  { key: "outfit", test: /Tops.*CLOTH/i, mode: "hue" },
  { key: "bottoms", test: /Bottoms.*CLOTH/i, mode: "hue" },
  { key: "accent", test: /Accessory.*CLOTH/i, mode: "hue" },
  { key: "skin", test: /_SKIN/i, mode: "scale" },
];

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h * 6) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h * 6) % 6];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

const ramp = (v, lo, hi) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));

function repaint(image, target, mode, skinBase, light) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width; canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  const [tr, tg, tb] = target;
  if (mode === "replace") {
    // keep the painted light and dark strokes, swap the colour
    let sum = 0, count = 0;
    for (let i = 0; i < data.length; i += 16) if (data[i + 3] > 16) { sum += luminance(data[i], data[i + 1], data[i + 2]); count++; }
    const mean = Math.max(1, sum / Math.max(1, count));
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const rel = luminance(data[i], data[i + 1], data[i + 2]) / mean;
      const shade = Math.min(1.25, Math.pow(rel, 0.85));
      const shine = Math.max(0, Math.min(0.75, (rel - 1.25) * 0.9));
      data[i] = Math.min(255, tr * shade + (255 - tr * shade) * shine);
      data[i + 1] = Math.min(255, tg * shade + (255 - tg * shade) * shine);
      data[i + 2] = Math.min(255, tb * shade + (255 - tb * shade) * shine);
    }
  } else if (mode === "hue") {
    // clothes: recolour the cloth, light and dark alike, and leave white parts (aprons, shirts, lace) alone
    const [th, ts, tl] = rgbToHsl(tr, tg, tb);
    const [ih, is, il] = light ? rgbToHsl(...light) : [];
    const weightOf = (r, g, b) => {
      const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255, light = luminance(r, g, b) / 255;
      return 1 - ramp(light, 0.7, 0.84) * (1 - ramp(chroma, 0.07, 0.2));
    };
    let sum = 0, count = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] <= 16) continue;
      const weight = weightOf(data[i], data[i + 1], data[i + 2]);
      sum += (luminance(data[i], data[i + 1], data[i + 2]) / 255) * weight; count += weight;
    }
    const mean = Math.max(0.06, sum / Math.max(1, count));
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const weight = weightOf(data[i], data[i + 1], data[i + 2]);
      if (weight <= 0) continue;
      const own = luminance(data[i], data[i + 1], data[i + 2]) / 255, rel = own / mean;
      const lightness = Math.max(0.02, Math.min(0.95, rel <= 1 ? tl * Math.pow(rel, 0.8) : tl + (1 - tl) * Math.min(0.8, (rel - 1) * 0.45)));
      let [r, g, b] = hslToRgb(th, ts, lightness);
      if (light) {
        // pale, weakly coloured cloth beside the main colour (sleeves, a blouse) takes the inner colour
        const top = Math.max(data[i], data[i + 1], data[i + 2], 1);
        const purity = (top - Math.min(data[i], data[i + 1], data[i + 2])) / top;
        const pale = ramp(own, 0.58, 0.72) * (1 - ramp(purity, 0.24, 0.36));
        if (pale > 0) {
          const [pr, pg, pb] = hslToRgb(ih, is, Math.max(0.05, Math.min(0.95, il * Math.pow(own / 0.85, 1.2))));
          r += (pr - r) * pale; g += (pg - g) * pale; b += (pb - b) * pale;
        }
      }
      data[i] += (r - data[i]) * weight; data[i + 1] += (g - data[i + 1]) * weight; data[i + 2] += (b - data[i + 2]) * weight;
    }
  } else {
    // skin: scale by the ratio between the wanted tone and the model's own tone, so blush and shading survive
    const [br, bg, bb] = skinBase;
    const kr = tr / br, kg = tg / bg, kb = tb / bb;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.min(255, data[i] * kr); data[i + 1] = Math.min(255, data[i + 1] * kg); data[i + 2] = Math.min(255, data[i + 2] * kb);
    }
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

function skinTone(image) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, 32, 32);
  const data = context.getImageData(0, 0, 32, 32).data;
  // the most common bright tone is the bare skin
  const tones = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) tones.push([data[i], data[i + 1], data[i + 2]]);
  tones.sort((a, b) => luminance(...b) - luminance(...a));
  return tones[Math.floor(tones.length * 0.25)] ?? [240, 215, 200];
}

/**
 * @param {import("@pixiv/three-vrm").VRM} vrm
 * @param {{hair?:string, brow?:string, eyes?:string, outfit?:string, inner?:string, bottoms?:string, accent?:string, skin?:string}} colors #rrggbb each
 * @returns {string[]} names of the materials that were recoloured
 */
export function tintVrm(vrm, colors) {
  const done = new Map();
  const touched = [];
  const materials = new Set();
  vrm.scene.traverse((object) => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  let faceSkin;
  for (const material of materials) if (/Face.*_SKIN/i.test(material.name) && material.map?.image) faceSkin = skinTone(material.map.image);
  for (const material of materials) {
    if (material.isOutline || /Outline/.test(material.name)) continue;
    const rule = RULES.find((r) => r.test.test(material.name));
    const color = rule && colors[rule.key];
    if (!color) continue;
    const target = hex(color);
    for (const slot of ["map", "shadeMultiplyTexture"]) {
      const texture = material[slot];
      if (!texture?.image) continue;
      const cacheKey = `${texture.source.uuid}:${rule.key}:${color}:${colors.inner ?? ""}`;
      let next = done.get(cacheKey);
      if (!next) {
        next = new THREE.CanvasTexture(repaint(texture.image, target, rule.mode, faceSkin ?? [240, 215, 200], rule.key === "outfit" && colors.inner ? hex(colors.inner) : null));
        for (const key of ["flipY", "colorSpace", "wrapS", "wrapT", "minFilter", "magFilter", "anisotropy", "channel"]) next[key] = texture[key];
        next.offset.copy(texture.offset); next.repeat.copy(texture.repeat);
        next.needsUpdate = true;
        done.set(cacheKey, next);
      }
      material[slot] = next;
    }
    if (rule.mode !== "scale") {
      // the model's own tint and shade colours were chosen for the old hue
      material.color?.setRGB(1, 1, 1);
      if (material.shadeColorFactor) {
        const shade = new THREE.Color(color).multiplyScalar(0.78);
        material.shadeColorFactor.copy(shade.lerp(new THREE.Color(0xffffff), 0.55));
      }
    }
    if (rule.mode === "replace") {
      // rim light, sphere highlights and glow were tinted for the old colour too
      const soft = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.6);
      for (const slot of ["parametricRimColorFactor", "matcapFactor", "emissive"]) {
        const value = material[slot];
        if (!value?.isColor) continue;
        const level = luminance(value.r, value.g, value.b);
        value.copy(soft).multiplyScalar(level);
      }
    }
    material.needsUpdate = true;
    touched.push(material.name);
  }
  return touched;
}
