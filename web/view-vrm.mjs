// The 3D view, bundled apart from the page's main script and started only when the user asks for 3D.
import { createVrmAvatarView } from "../packages/avatar-view-vrm/src/index.js";
import { pickModel } from "../packages/avatar-view-vrm/src/models.js";

const decoded = new Map();
async function modelBytes(models, name) {
  if (!decoded.has(name)) {
    const carried = models[name];
    if (!carried) throw new Error(`3Dモデル ${name} がこのページに入っていません`);
    decoded.set(name, carried.startsWith("./")
      ? new Uint8Array(await (await fetch(carried)).arrayBuffer())
      : Uint8Array.from(atob(carried), (c) => c.charCodeAt(0)));
  }
  return decoded.get(name);
}

globalThis.avatarForge3d = {
  async createAvatarView(container, { appearance, name, models }) {
    const vrmData = await modelBytes(models, pickModel(appearance.style));
    // the page paints the scene behind the avatar itself
    return createVrmAvatarView(container, { appearance, name, vrmData, background: false, framing: "bust" });
  },
};
