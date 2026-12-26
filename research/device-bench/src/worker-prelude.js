// Goes in front of the voice worker: answers how much memory its WebAssembly holds, without a change to voice/.
(() => {
  const memories = new Set();
  const note = (instance) => { for (const v of Object.values(instance.exports)) if (v instanceof WebAssembly.Memory) memories.add(v); };
  for (const name of ["instantiate", "instantiateStreaming"]) {
    const own = WebAssembly[name];
    if (own) WebAssembly[name] = async (...args) => { const made = await own.apply(WebAssembly, args); note(made.instance ?? made); return made; };
  }
  const Own = WebAssembly.Instance;
  WebAssembly.Instance = new Proxy(Own, { construct(target, args) { const made = new target(...args); note(made); return made; } });
  self.addEventListener("message", (event) => {
    if (event.data?.type !== "bench-memory") return;
    event.stopImmediatePropagation(); // the worker takes every message it does not know for a line to speak
    self.postMessage({ type: "bench-memory", bytes: [...memories].reduce((n, m) => n + m.buffer.byteLength, 0) });
  });
})();
