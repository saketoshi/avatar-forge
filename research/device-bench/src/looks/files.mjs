/** The page's own files, read whole. `bytes` is what they came to, for the report. */
export const received = { bytes: 0 };
export async function load(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const data = await response.arrayBuffer();
  received.bytes += data.byteLength;
  return data;
}
export const loadJson = async (path) => JSON.parse(new TextDecoder().decode(await load(path)));
/** Bytes that build.mjs wrote as a JSON string of base64: claude.ai refuses to serve files of a type it does not know. */
export const loadBytes = async (path) => Uint8Array.from(atob(await loadJson(path)), (c) => c.charCodeAt(0));
