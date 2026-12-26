// Both looks of packages/avatar-view that start from a picture: the drawing on a 2D canvas and the photo on a WebGL mesh.
import { createAvatarView } from "../../../../packages/avatar-view/src/index.js";
import { loadJson } from "./files.mjs";

export async function create(container, { file, docs }) {
  const view = await createAvatarView(container, { appearance: docs.appearance, name: docs.name, personality: docs.persona.personality.domains, pack: await loadJson(file), reducedMotion: false });
  return Object.assign(Object.create(view), { draws: () => view.stats.frames, notes: () => ({}) });
}
