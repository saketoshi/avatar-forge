// What an AI needs to know to dress a splat animal: the format, its measures and worked examples.
import { ANCHORS, SHAPES, LIMITS } from './outfit.js';

const ring = (r, n = 12) => Array.from({ length: n }, (_, i) => [Math.round(Math.cos(i / n * 6.2832) * r * 1000) / 1000, Math.round(Math.sin(i / n * 6.2832) * r * 1000) / 1000, 0]);

/** Ready-made things. An AI may copy, recolour or change them. */
export const EXAMPLES = {
  sweater: { name: 'セーター', parts: [{ shape: 'cloth', on: 'chest', from: 0.3, to: 1, thick: 0.05, color: '#b5483a', color2: '#f3e6cf', pattern: 'stripes', weave: 'knit', scale: 1.4 }, { shape: 'wrap', on: 'neck', at: [0, 0.03, 0], r: 0.05, flat: 1.8, color: '#b5483a', weave: 'knit' }] },
  vest: { name: 'ベスト', parts: [{ shape: 'cloth', on: 'chest', from: 0.35, to: 1, open: 0.12, thick: 0.035, color: '#3f5a46', weave: 'cloth' }, ...[0.05, -0.12].map((y) => ({ shape: 'ball', on: 'chest', at: [0.17, y, 0.06], size: [0.05, 0.05, 0.03], color: '#caa75a', weave: 'metal' }))] },
  scarf: { name: 'マフラー', parts: [{ shape: 'wrap', on: 'neck', at: [0, 0, 0], r: 0.05, flat: 2.2, color: '#c8453b', weave: 'knit' }, { shape: 'wrap', on: 'neck', at: [0, 0.1, 0], r: 0.05, flat: 1.8, slope: 0.5, color: '#bb3d34', weave: 'knit' }, { shape: 'plate', on: 'chest', hug: true, points: [[0.1, 0.2], [0.28, 0.2], [0.3, -0.32], [0.12, -0.32]], depth: 0.07, color: '#c8453b', weave: 'knit' }] },
  apron: { name: 'エプロン', parts: [{ shape: 'plate', on: 'belly', hug: true, hem: true, points: [[-0.17, 0.5], [0.17, 0.5], [0.2, 0.18], [0.31, 0.1], [0.31, -0.4], [-0.31, -0.4], [-0.31, 0.1], [-0.2, 0.18]], depth: 0.03, color: '#35506b' }, { shape: 'wrap', on: 'neck', r: 0.014, flat: 2.5, slope: 0.5, color: '#35506b' }, { shape: 'plate', on: 'belly', hug: true, hem: true, at: [0, 0, 0.03], points: [[-0.16, 0.0], [0.16, 0.0], [0.14, -0.2], [-0.14, -0.2]], depth: 0.03, color: '#2c435a' }] },
  beret: { name: 'ベレー帽', parts: [{ shape: 'lathe', on: 'headTop', at: [0.05, -0.12, 0.05], turn: [8, 0, -10], round: true, profile: [[0.24, 0], [0.4, 0.06], [0.42, 0.11], [0.34, 0.18], [0.16, 0.22], [0, 0.23]], color: '#7a2f45', weave: 'fluff' }, { shape: 'tube', on: 'headTop', at: [0.09, 0.08, 0.05], points: [[0, 0, 0], [0.02, 0.09, 0]], r: 0.014, color: '#7a2f45' }] },
  strawHat: { name: '麦わら帽子', parts: [{ shape: 'lathe', on: 'headTop', at: [0, -0.09, 0.02], turn: [6, 0, 0], profile: [[0.27, -0.01], [0.62, -0.05], [0.63, -0.03], [0.29, 0.02], [0.27, 0.2], [0.2, 0.26], [0, 0.27]], color: '#dcb76a', weave: 'straw' }, { shape: 'lathe', on: 'headTop', at: [0, -0.09, 0.02], turn: [6, 0, 0], profile: [[0.3, 0.02], [0.292, 0.09]], color: '#2f3f5c' }] },
  glasses: { name: '丸めがね', parts: [{ shape: 'tube', on: 'eyeL', mirror: true, at: [0, 0, 0.07], points: ring(0.14), closed: true, hug: true, r: 0.009, color: '#8c6a35', weave: 'metal' }, { shape: 'tube', on: 'eyes', at: [0, 0.03, 0.05], points: [[-0.08, 0, 0], [0, 0.025, 0.02], [0.08, 0, 0]], hug: true, r: 0.009, color: '#8c6a35', weave: 'metal' }] },
  headphones: { name: 'ヘッドホン', parts: [{ shape: 'wrap', on: 'face', r: 0.026, flat: 2, reach: 0.95, color: '#2b2d33', weave: 'glossy' }, { shape: 'ball', on: 'face', mirror: true, at: [0.5, -0.02, 0], size: [0.16, 0.34, 0.32], color: '#e8e4da', weave: 'glossy' }] },
  flower: { name: '耳元の花', parts: [...Array.from({ length: 5 }, (_, i) => ({ shape: 'ball', on: 'earR', at: [-0.04 + Math.cos(i * 1.257) * 0.07, -0.16 + Math.sin(i * 1.257) * 0.07, 0.14], size: [0.1, 0.1, 0.04], color: '#f2a7b8' })), { shape: 'ball', on: 'earR', at: [-0.04, -0.16, 0.17], r: 0.035, color: '#f0c341' }] },
  mug: { name: 'マグカップ', parts: [{ shape: 'lathe', on: 'hands', at: [0, -0.02, 0.13], profile: [[0, 0], [0.11, 0], [0.125, 0.03], [0.125, 0.24], [0.11, 0.24], [0.108, 0.19], [0, 0.19]], color: '#e9e2d3', weave: 'glossy' }, { shape: 'lathe', on: 'hands', at: [0, -0.02, 0.13], profile: [[0.107, 0.2], [0, 0.2]], color: '#5a3420', weave: 'glossy' }, { shape: 'tube', on: 'hands', at: [0.12, -0.02, 0.13], points: [[0, 0.19, 0], [0.09, 0.17, 0], [0.09, 0.08, 0], [0, 0.06, 0]], r: 0.017, color: '#e9e2d3', weave: 'glossy' }] },
  book: { name: '本', parts: [{ shape: 'box', on: 'hands', at: [0, 0.02, 0.12], turn: [-20, 0, 0], size: [0.3, 0.36, 0.07], color: '#f3ead6' }, { shape: 'box', on: 'hands', at: [0, 0.005, 0.158], turn: [-20, 0, 0], size: [0.33, 0.39, 0.015], color: '#3c5f7c' }, { shape: 'box', on: 'hands', at: [0, 0.06, 0.175], turn: [-20, 0, 0], size: [0.18, 0.07, 0.01], color: '#e2c27c' }] },
};

/** The full instructions for an AI. `sizes` comes from renderer.measures(). Its answer goes to setOutfit(). */
export function guide({ animal = 'animal', sizes = {}, wearing = null } = {}) {
  return `You dress a realistic 3D animal (${animal}) by writing one JSON object. A program builds the shapes from it. Answer with JSON only.

{"items":[{"name":"short name in the user's language","parts":[PART, ...]}]}

Unit: 1 = the width of the animal's head. x = right in the picture, y = up, z = towards the viewer.
Sizes of this animal: ${JSON.stringify(sizes)}

Every PART has "shape" and "on" (the place it is fixed to: ${ANCHORS.join(', ')}). Things on the head turn with the head. All other fields are optional:
"at":[x,y,z] moves it from that place. "turn":[x,y,z] turns it in degrees. "mirror":true also makes the copy on the other side; on eyeL/earL/handL the copy goes to the R place.
"color":"#rrggbb", "color2", "pattern": stripes | pinstripes | check | dots, "scale": pattern size, "weave": cloth | knit | straw | fluff | wood | metal | glossy.

Shapes (${SHAPES.join(', ')}):
- cloth: a garment that follows the body. "from","to": height, 0 = ground, 1 = neck. "thick" 0.02-0.08. "open": half width of an opening down the front (vest, coat). With "on":"face" it becomes a cap or hood, and "from" is how far above the eyes it starts.
- wrap: a band around the neck or belly. "r" thickness, "flat" 1-6 makes it taller, "slope" (default 0.35 on neck) lowers the front and lifts the back. Scarf, collar, necklace, belt. A belt goes around the arms too, so use one only over a cloth. On "brow" it goes around the forehead (headband). On "face" it goes over the head from ear to ear; "reach" 0.4-1 is how far down it comes (headphones, hair band).
- plate: a flat shape. "points":[[x,y],...] outline, "depth", "round":true for smooth outlines. "hug":true lays it on the body (on chest or belly: apron, neckerchief, tie, badge; on back: cape). "hem":true adds a seam.
- lathe: "profile":[[radius,height],...] turned around the vertical axis, from bottom outside to top centre; "round":true smooths it. Hats, cups, bowls, bells.
- tube: "points":[[x,y,z],...] smooth curve, "r", "flat", "closed":true, "hug":true to lie on the body, or on the head never to sink into the face. Frames, handles, cords, stems.
- ball: "r" or "size":[x,y,z]. box: "size":[x,y,z].

Advice: the animal's paws do not move or grip, so put held things on "hands" with z about 0.1; the program moves them forward until the body does not cover them. An umbrella, flag or staff goes on handL or handR, 0.3 or more to the side, and an umbrella opens above the top of the head. A hat sits at y about -0.09 on headTop, with a radius of 0.25-0.4 at its base so the ears stay free. Muzzle and beak must stay free. List clothes first, then what lies on them. At most ${LIMITS.items} items with ${LIMITS.parts} parts each. Prefer few large, clearly recognisable shapes with one or two colours: the animal is shown small.
The answer replaces everything worn, so repeat what should stay.${wearing ? `\nWorn now: ${JSON.stringify(wearing)}` : ''}

Examples: ${JSON.stringify({ items: ['scarf', 'beret', 'mug', 'glasses'].map((k) => EXAMPLES[k]) })}`;
}
