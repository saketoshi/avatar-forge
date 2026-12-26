// The doll view, bundled apart from the page's main script like the 3D view. It needs no model files.
// The page paints the scene behind the avatar itself, as it does for the 3D view.
import { createDollAvatarView } from "../packages/avatar-view-doll/src/index.js";
import { motionFromPersona } from "../packages/avatar-view-vrm/src/style.js";

globalThis.avatarForgeDoll = {
  async createAvatarView(container, { appearance, name, persona, variant }) {
    const view = createDollAvatarView(container, { appearance, name, variant: variant ?? "felt", background: false, framing: "full", motion: motionFromPersona(persona) });
    globalThis.avatarForgeDoll.current = view; // the view now on the page, for checks: current.debug.snapshot()
    return view;
  },
};
