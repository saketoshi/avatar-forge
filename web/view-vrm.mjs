// The 3D view, bundled apart from the page's main script and started only when the user asks for 3D.
import { createVrmAvatarView } from "../packages/avatar-view-vrm/src/index.js";
import { pickModel } from "../packages/avatar-view-vrm/src/models.js";
import { motionFromPersona } from "../packages/avatar-view-vrm/src/style.js";
import { gunzipSync } from "fflate";
import idle from "../packages/avatar-view-vrm/assets/motions/Idle_Loop.vrma";
import talking from "../packages/avatar-view-vrm/assets/motions/Idle_Talking_Loop.vrma";

const decoded = new Map();
async function modelBytes(models, name) {
  if (!decoded.has(name)) {
    const carried = models[name];
    if (!carried) throw new Error(`3Dモデル ${name} がこのページに入っていません`);
    const bytes = carried.startsWith("./")
      ? new Uint8Array(await (await fetch(carried)).arrayBuffer())
      : Uint8Array.from(atob(carried), (c) => c.charCodeAt(0));
    // a page that carries its models carries them gzipped (0x1f 0x8b), a quarter of the size
    decoded.set(name, bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes);
  }
  return decoded.get(name);
}

// ?fps on the page's address shows the measured frame rate over the avatar, for checking a real device
function showFrameRate(container, view) {
  const label = Object.assign(document.createElement("div"), { textContent: "… fps" });
  label.style.cssText = "position:absolute;top:4px;left:4px;padding:1px 6px;border-radius:6px;background:#000a;color:#fff;font:12px/1.5 monospace";
  container.append(label);
  let frames = view.debug.snapshot().frames, at = performance.now();
  const timer = setInterval(() => {
    if (!label.isConnected) return clearInterval(timer);
    const snap = view.debug.snapshot(), now = performance.now();
    label.textContent = `${Math.round(((snap.frames - frames) * 1000) / (now - at))} fps ・ 解像度 x${snap.quality.toFixed(2)}`;
    frames = snap.frames; at = now;
  }, 1000);
}

globalThis.avatarForge3d = {
  async createAvatarView(container, { appearance, name, persona, models }) {
    const vrmData = await modelBytes(models, pickModel(appearance.style));
    // the page paints the scene behind the avatar itself
    // how much and how fast the body moves follows the character's personality
    const view = await createVrmAvatarView(container, { appearance, name, vrmData, background: false, framing: "bust", motion: motionFromPersona(persona), animations: { idle, talking } });
    if (new URLSearchParams(location.search).has("fps")) showFrameRate(container, view);
    globalThis.avatarForge3d.current = view; // the view now on the page, for checks: current.debug.snapshot()
    return view;
  },
};
