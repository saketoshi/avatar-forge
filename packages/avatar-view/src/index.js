// Public entry: createAvatarView(container, options) -> view
import { AvatarController, STATES, EXPRESSION_NAMES, GESTURE_NAMES, DEFAULT_MOTION, motionFromPersonality } from './core/controller.js';
import { adaptAppearance } from './core/adapt.js';
import { createRenderer as create2d } from './renderer2d/index.js';
import { createRenderer as createIllust } from './renderer-illust/index.js';
import { createRenderer as createMascot } from './renderer-mascot/index.js';
import { createRenderer as createPhoto3d } from './renderer-photo3d/index.js';
import { createRenderer as createHead3d } from './renderer-head3d/index.js';
import { createRenderer as createSplat } from './renderer-splat/index.js';
import { createRenderer as createPhotoface } from './renderer-photoface/index.js';

export { AvatarController, STATES, EXPRESSION_NAMES, GESTURE_NAMES, DEFAULT_MOTION, motionFromPersonality, adaptAppearance };
export { normalizeAppearance, APPEARANCE_OPTIONS, DEFAULT_APPEARANCE } from './core/appearance.js';
export { neutralPose } from './core/pose.js';
export { textToUnits } from './core/lipsync.js';

/**
 * @param {HTMLElement} container needs a definite size (width and height)
 * @param {object} [options]
 * @param {object} [options.appearance] avatar-forge appearance.json (with `style`) or this package's own shape
 * @param {string} [options.name]
 * @param {(container: HTMLElement, o: object) => Promise<object>} [options.createRenderer] another renderer with the same contract (e.g. VRM)
 * @param {object} [options.pack] illustration pack (tools/build_illust_pack.py); when given, the generated illustration is animated instead of the procedural drawing
 * @param {'anime'|'mascot'} [options.look] drawing style of the procedural renderer; 'mascot' = small round doll-like character with dot eyes (also read from appearance.style.look)
 * @param {boolean} [options.transparent] no background
 * @param {boolean} [options.followPointer] eyes follow the pointer (default true)
 * @param {boolean} [options.autoStart] run the frame loop (default true); false = call view.step(dt) yourself
 * @param {object} [options.motion] motion profile (see DEFAULT_MOTION), or
 * @param {Array} [options.personality] personality-insight `domains`; converted with motionFromPersonality
 * @param {number} [options.seed] fixes the random timing (tests)
 */
export async function createAvatarView(container, options = {}) {
  const appearance = adaptAppearance(options.appearance, options.name);
  if (options.look === 'mascot' || options.look === 'anime') appearance.style = options.look;
  if (options.look === 'classic') { appearance.style = 'mascot'; appearance.ink = 'bold'; }
  const reduced = options.reducedMotion ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const controller = new AvatarController({ seed: options.seed, reducedMotion: reduced, thinkingPose: options.thinkingPose, motion: options.motion || (options.personality ? motionFromPersonality(options.personality) : undefined) });
  const drawers = { photoface: createPhotoface, head3d: createHead3d, splat: createSplat, photo3d: createPhoto3d };
  const make = options.createRenderer || (options.pack ? drawers[options.pack.kind] || createIllust : appearance.style === 'mascot' ? createMascot : create2d);
  const renderer = await make(container, { appearance, transparent: !!options.transparent, pixelRatio: options.pixelRatio, vrmUrl: options.vrmUrl, pack: options.pack, framing: options.framing, zoom: options.zoom, preserveDrawingBuffer: options.preserveDrawingBuffer });

  let raf = 0;
  let last = 0;
  let disposed = false;
  const stats = { fps: 0, frames: 0, lastFrameMs: 0 };
  let fpsT = 0, fpsN = 0;

  function step(dt) {
    if (disposed) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    renderer.render(controller.step(dt), dt);
    stats.frames++;
    if (t0) stats.lastFrameMs = performance.now() - t0;
  }
  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    fpsT += dt; fpsN++;
    if (fpsT >= 0.5) { stats.fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
    step(dt);
  }
  function start() { if (!raf && !disposed) { last = 0; raf = requestAnimationFrame(frame); } }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  const onVisibility = () => { if (document.hidden) stop(); else if (options.autoStart !== false) start(); };
  const onPointer = (e) => {
    const r = container.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // face is around 35% from the top of the view
    const x = ((e.clientX - (r.left + r.width / 2)) / (r.width / 2));
    const y = -((e.clientY - (r.top + r.height * 0.35)) / (r.height / 2));
    controller.lookAt(Math.max(-1, Math.min(1, x * 0.8)), Math.max(-1, Math.min(1, y * 0.8)), 2.2);
  };
  let ro = null;
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => { if (!disposed) renderer.resize(); }); ro.observe(container); }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  if (options.followPointer !== false && typeof window !== 'undefined') window.addEventListener('pointermove', onPointer, { passive: true });

  step(0);
  if (options.autoStart !== false) start();

  return {
    appearance,
    controller,
    renderer,
    stats,
    setState: (s) => controller.setState(s),
    setExpression: (name, intensity) => controller.setExpression(name, intensity),
    playGesture: (name) => (name && name !== 'none' ? controller.playGesture(name) : false),
    /** @returns {number} estimated duration in ms when driven by text */
    speak: (req) => controller.speak(req),
    stopSpeaking: () => controller.stopSpeaking(),
    setViseme: (v) => controller.setViseme(v),
    setMotionProfile: (m) => controller.setMotionProfile(m),
    lookAt: (x, y, hold) => controller.lookAt(x, y, hold),
    /** Splat animals only: put on clothes and belongings described as data (src/renderer-splat/outfit-guide.js); null takes them off. */
    setOutfit: (outfit) => (renderer.setOutfit ? renderer.setOutfit(outfit) : ['this kind of avatar cannot be dressed']),
    wink: (side) => controller.wink(side),
    step,
    start,
    stop,
    resize: () => renderer.resize(),
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      if (ro) ro.disconnect();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      if (typeof window !== 'undefined') window.removeEventListener('pointermove', onPointer);
      renderer.dispose();
    },
  };
}
