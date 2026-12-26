// Reading and writing packages. A folder or ZIP may come from someone else, so sizes, counts, names and links are
// checked before anything is unpacked, and nothing is ever extracted to disk.
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { unzipSync, zipSync } from "fflate";

export const MAX = { files: 200, file: 20e6, total: 50e6 };
const NAME = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.[a-z0-9]+$/;

function limiter() {
  const seen = new Set();
  let total = 0;
  return (name, size) => {
    if (!NAME.test(name)) throw new Error(`file name not allowed: ${JSON.stringify(name)}`);
    if (seen.has(name)) throw new Error(`two files have the same name: ${name}`);
    seen.add(name);
    total += size;
    if (seen.size > MAX.files || size > MAX.file || total > MAX.total) throw new Error("the package is too large");
  };
}

export function readPackage(path) {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new Error("links cannot be read");
  return stat.isDirectory() ? readFolder(path) : readZip(readFileSync(path));
}

function readFolder(root) {
  const files = new Map();
  const allow = limiter();
  const walk = (prefix) => {
    for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(name);
      else if (!entry.isFile()) throw new Error(`not a regular file: ${name}`);
      else {
        allow(name, lstatSync(join(root, name)).size);
        files.set(name, new Uint8Array(readFileSync(join(root, name))));
      }
    }
  };
  walk("");
  return files;
}

export function readZip(bytes) {
  const allow = limiter();
  // originalSize comes from the archive's own directory; fflate inflates into a buffer of that size and no larger.
  const out = unzipSync(new Uint8Array(bytes), { filter: (f) => { if (f.name.endsWith("/")) return false; allow(f.name, f.originalSize); return true; } });
  return new Map(Object.entries(out));
}

export const writeZip = (files) =>
  zipSync(Object.fromEntries([...files].map(([name, data]) => [name, typeof data === "string" ? new TextEncoder().encode(data) : data])), { level: 9 });
