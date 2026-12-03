import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants } from "node:zlib";
import files from "../src/constants/playerTransferFiles.json" with { type: "json" };

const project = fileURLToPath(new URL("../", import.meta.url));
const output = join(project, ".model-transfer");
const quality = 11;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function replace(path, bytes) {
  const temporary = path + "." + randomUUID() + ".tmp";
  await mkdir(dirname(path), { recursive: true });
  await writeFile(temporary, bytes);
  await rename(temporary, path);
}

const data = {};
const index = join(output, "index.json");
let previous = {};
try {
  previous = JSON.parse(await readFile(index, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
}

for (const file of files) {
  const source = await readFile(join(project, "public/models/player", file));
  const digest = hash(source);
  const brPath = join(".model-transfer", file + ".br");
  const sidecar = join(project, brPath);
  const cached = previous[file];
  if (cached?.sha256 === digest && cached.quality === quality && cached.brPath === brPath) {
    try {
      const existing = await readFile(sidecar);
      if (hash(existing) === cached.brSha256) {
        data[file] = { brPath, sha256: digest, brSha256: cached.brSha256, brSize: existing.length, quality };
        continue;
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const encoded = brotliCompressSync(source, {
    params: { [constants.BROTLI_PARAM_QUALITY]: quality },
  });
  await replace(sidecar, encoded);
  data[file] = {
    brPath, sha256: digest,
    brSha256: hash(encoded), brSize: encoded.length, quality,
  };
}
await replace(index, JSON.stringify(data));
