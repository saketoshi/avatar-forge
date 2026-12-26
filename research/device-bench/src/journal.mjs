// Where a run is written down while it goes on. This browser's own storage outlives the page, so a page that the system ended is
// found out the next time it opens. On claude.ai the run is also kept with the page (`db`), where its owner's Claude can read it.
const KEY = "device-bench:run";

export const journal = {
  read() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  write(run) { try { localStorage.setItem(KEY, JSON.stringify(run)); return true; } catch { return false; } },
};

let db = null, sending = false, next = null;
export const shared = Promise.resolve(globalThis.claude?.use?.("db")).then((found) => { db = found ?? null; return Boolean(db); }, () => false);

/** Sends the newest state of a run, one at a time. Resolves to whether it is kept. */
export async function send(run) {
  next = JSON.stringify(run);
  if (!(await shared)) return false;
  if (sending) return true;
  sending = true;
  let kept = true;
  while (next) {
    const now = JSON.parse(next);
    next = null;
    try { await db.doc(`runs/${now.id}`).set(now); kept = true; } catch (error) { console.warn("db:", error); kept = false; }
  }
  sending = false;
  return kept;
}
