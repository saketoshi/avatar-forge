// Text -> words with readings and accents, by Open JTalk running in WebAssembly on our small dictionary.
import openjtalk from "./vendor/openjtalk.mjs";

async function gunzip(bytes) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;     // a server or a bundler may have unpacked it already
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

/** The bytes of vendor/openjtalk.wasm, assets/dictionary.bin.gz and vendor/placeholder.htsvoice. */
export async function loadOpenJTalk({ wasm, dictionary, voice }) {
  const [core, packed] = await Promise.all([openjtalk({ wasmBinary: wasm }), gunzip(dictionary)]);
  const headLength = new DataView(packed.buffer, packed.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(packed.subarray(4, 4 + headLength)));
  core.FS.mkdir("/dic");
  let at = 4 + headLength;
  for (const [name, size] of head) {
    core.FS.writeFile(`/dic/${name}`, packed.subarray(at, at + size));
    at += size;
  }
  // The library also wants a voice for its own synthesizer, which is not used here: ours is a valid file of zeros.
  core.FS.writeFile("/none", new Uint8Array(voice));
  const rc = core.ccall("ojt_configure", "number", ["string", "string"], ["/dic", "/none"]);
  if (rc < 0) throw new Error(`Open JTalk did not start (${rc})`);

  return {
    /** The words of a sentence: {string, pos, orig, pron, acc, mora_size, chain_flag, ...}. */
    words(text) {
      const cap = Math.max(32768, text.length * 1024);
      const out = core._malloc(cap);
      try {
        const rc = core.ccall("ojt_run_frontend", "number", ["string", "number", "number"], [text, out, cap]);
        if (rc < 0) throw new Error(`Open JTalk could not read the text (${rc})`);
        return core.UTF8ToString(out).split("\n").filter(Boolean).map((line) => JSON.parse(line));
      } finally {
        core._free(out);
      }
    },
  };
}
