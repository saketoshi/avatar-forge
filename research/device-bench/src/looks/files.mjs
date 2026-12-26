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
