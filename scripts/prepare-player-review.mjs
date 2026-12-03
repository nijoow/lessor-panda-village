import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const source = process.argv[2];
if (!source) throw new Error("Usage: node scripts/prepare-player-review.mjs /path/to/repa_neutral_rigged_v2.glb");
const bytes = await readFile(source);
const hash = createHash("sha256").update(bytes).digest("hex");
if (hash !== "55381d01f7212b239b63b1edb0ccbb09218a6db539905149bfbb5e6fc3b36ae2")
  throw new Error("Candidate differs from the inspected neutral-v2; inspect and update its profile before use.");
const directory = new URL("../.local-review/", import.meta.url);
await mkdir(directory, { recursive: true });
// Exclusive creation preserves any existing local review copy.
try { await writeFile(new URL("neutral-v2.glb", directory), bytes, { flag: "wx" }); }
catch (error) {
  if (error.code !== "EEXIST") throw error;
  const existing = await readFile(new URL("neutral-v2.glb", directory));
  if (!existing.equals(bytes)) throw new Error("Existing review copy differs; left unchanged.");
}
console.log(`Review copy ready; original unchanged. SHA-256 ${hash}`);
