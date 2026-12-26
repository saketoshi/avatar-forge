// The doll view, bundled apart from the page's main script like the 3D view. It needs no model files.
import { createDollAvatarView } from "../packages/avatar-view-doll/src/index.js";
import { motionFromPersona } from "../packages/avatar-view-vrm/src/style.js";

// which of the three dolls a character gets, until the appearance says so itself
const variantOf = (style) => ({ feminine: "felt", masculine: "clay" })[style?.presentation] ?? "knit";

globalThis.avatarForgeDoll = {
  async createAvatarView(container, { appearance, name, persona, variant }) {
    const view = createDollAvatarView(container, { appearance, name, variant: variant ?? variantOf(appearance?.style), framing: "full", motion: motionFromPersona(persona) });
    globalThis.avatarForgeDoll.current = view; // the view now on the page, for checks: current.debug.snapshot()
    return view;
  },
};
