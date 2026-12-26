import { createVrmAvatarView } from "../../../../packages/avatar-view-vrm/src/index.js";
import { motionFromPersona } from "../../../../packages/avatar-view-vrm/src/style.js";
import idle from "../../../../packages/avatar-view-vrm/assets/motions/Idle_Loop.vrma";
import talking from "../../../../packages/avatar-view-vrm/assets/motions/Idle_Talking_Loop.vrma";
import { load } from "./files.mjs";

export async function create(container, { file, docs }) {
  const view = await createVrmAvatarView(container, { appearance: docs.appearance, name: docs.name, vrmData: new Uint8Array(await load(file)), framing: "bust", motion: motionFromPersona(docs.persona), animations: { idle, talking } });
  let lowest = 1; // this look draws fewer pixels when it falls behind, which a frame rate alone would hide
  return Object.assign(Object.create(view), {
    draws: () => { const { frames, quality } = view.debug.snapshot(); lowest = Math.min(lowest, quality); return frames; },
    notes: () => ({ resolutionScale: view.debug.snapshot().quality, lowestResolutionScale: lowest }),
  });
}
