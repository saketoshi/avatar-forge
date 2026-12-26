// The built-in avatar view: the parametric portrait, animated. Same interface as packages/avatar-view.
import { renderPortrait } from "../src/portrait.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const HEAD = {
  nod: [[0, 0], [0, 7], [0, 0], [0, 6], [0, 0]], shake: [[0, 0], [-5, 0], [5, 0], [-4, 0], [0, 0]], bow: [[0, 0], [0, 26], [0, 26], [0, 0]],
  think: [[0, 0], [5, 2], [5, 2], [0, 0]], wave: [[0, 0], [-4, -2], [4, -2], [-4, -2], [0, 0]],
};

export async function createAvatarView(container, { appearance, name }) {
  container.innerHTML = renderPortrait(appearance.style, name, "relaxed");
  const svg = container.querySelector("svg");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let alive = true, talk = 0;

  (async () => {
    while (alive) {
      await wait(2200 + Math.random() * 3200);
      if (still.matches) continue;
      svg.dataset.blink = "";
      await wait(130);
      delete svg.dataset.blink;
    }
  })();

  const stopSpeaking = () => { talk++; delete svg.dataset.talking; };
  return {
    setState(state) { container.dataset.state = state; },
    setExpression(expression) { svg.dataset.expression = expression; },
    playGesture(gesture) {
      const frames = HEAD[gesture];
      if (!frames || still.matches) return;
      const moves = frames.map(([turn, down]) => ({ transform: `translateY(${down}px) rotate(${turn}deg)` }));
      for (const part of svg.querySelectorAll(".head,.head-back")) part.animate(moves, { duration: 780, easing: "ease-in-out" });
      if (gesture === "wave" || gesture === "bow") svg.animate(moves.map((_, i) => ({ transform: `translateY(${i % 2 ? (gesture === "bow" ? 10 : -7) : 0}px)` })), { duration: 780, easing: "ease-in-out" });
    },
    speak({ text, analyser, durationMs }) {
      const mine = ++talk;
      const samples = analyser && new Float32Array(analyser.fftSize);
      const end = performance.now() + (durationMs ?? text.length * 110);
      svg.dataset.talking = "";
      const tick = (now) => {
        if (mine !== talk) return;
        if (now > end) return stopSpeaking();
        let open;
        if (samples) {
          analyser.getFloatTimeDomainData(samples);
          open = Math.min(1, Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length) * 7);
        } else open = Math.abs(Math.sin(now / 85)) * (0.55 + 0.45 * Math.sin(now / 230));
        svg.style.setProperty("--mouth", (0.12 + 0.88 * Math.max(0, open)).toFixed(2));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    stopSpeaking,
    dispose() { alive = false; stopSpeaking(); container.replaceChildren(); },
  };
}
