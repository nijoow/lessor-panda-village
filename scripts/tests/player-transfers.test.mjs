import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { get as httpGet } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { NextRequest } from "next/server.js";
import files from "../../src/constants/playerTransferFiles.json" with { type: "json" };
import { loadSource } from "./helpers/load-source.mjs";

test("only Brotli uses the internal transfer route and model URLs keep their version", () => {
  const { config, proxy } = loadSource("src/proxy.ts", {}, { Response, Headers });
  for (const file of files) {
    const publicPath = "/models/player/" + file;
    assert.ok(config.matcher.some(pattern => pattern === publicPath ||
      (pattern.endsWith("/:path*") && publicPath.startsWith(pattern.slice(0, -6)))),
    `Next's matcher must route ${file} to the proxy`);
    const url = "http://localhost" + publicPath + "?v=1234";
    const response = (accept) => proxy(new NextRequest(url, { headers: { "Accept-Encoding": accept } }));
    assert.equal(response("br").headers.get("x-middleware-rewrite"), url.replace("/models/player/", "/api/player-model/"));
    const raw = response("br;q=0, identity");
    assert.equal(raw.headers.get("x-middleware-next"), "1");
    assert.match(raw.headers.get("vary"), /Accept-Encoding/i);
    assert.match(raw.headers.get("cache-control"), /must-revalidate/);
    const gzip = response("gzip, identity;q=0");
    assert.equal(gzip.headers.get("x-middleware-next"), "1");
    assert.equal(gzip.headers.get("x-middleware-request-accept-encoding"), "gzip");
    assert.doesNotMatch(gzip.headers.get("cache-control"), /no-transform/);
    assert.equal(response("*;q=0").status, 406);
  }
});

test("player transfers rebuild lossless sidecars and negotiate the model representation", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "player-transfer-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const file of ["scripts/prepare-player-transfers.mjs", "src/constants/playerTransferFiles.json"]) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await cp(new URL("../../" + file, import.meta.url), join(root, file));
  }
  for (const file of files) {
    const path = join(root, "public/models/player", file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, Buffer.from(file.repeat(100)));
  }
  const build = () => execFileSync(process.execPath, [join(root, "scripts/prepare-player-transfers.mjs")]);
  build();
  const [file] = files;
  const sidecar = join(root, ".model-transfer", file + ".br");
  const source = Buffer.from("updated model bytes".repeat(100));
  await writeFile(join(root, "public/models/player", file), source);
  build();
  await writeFile(sidecar, "damaged");
  build();
  await rm(sidecar);
  build();
  for (const asset of files) {
    assert.deepEqual(brotliDecompressSync(await readFile(join(root, ".model-transfer", asset + ".br"))),
      await readFile(join(root, "public/models/player", asset)));
  }

  const { GET, HEAD } = loadSource("src/app/api/player-model/[...path]/route.ts", {
    "node:fs": { createReadStream: (path, options) => createReadStream(join(root, path), options) },
    "node:fs/promises": { readFile: (path, options) => readFile(join(root, path), options) },
  }, { process: { env: { NODE_ENV: "production" } }, Headers, Response, URL });
  const version = createHash("sha256").update(source).digest("hex").slice(0, 12);
  const url = "http://localhost/models/player/" + file;
  const context = { params: Promise.resolve({ path: file.split("/") }) };
  const get = (headers = {}, suffix = "") => GET(new Request(url + suffix, { headers }), context);
  const { playerTransferEncoding } = loadSource("src/lib/player/transferEncoding.ts");
  for (const [accept, expected] of [
    ["br", "br"], ["gzip, BR", "br"], ["*", "br"], ["br;q=0.2", "br"],
    ["identity;q=0.4, br;q=0.4", "br"], ["*;q=0, br;q=0.1", "br"],
    ["br;q=0, *;q=1", "gzip"], ["br;q=0.9, identity", "identity"], ["gzip", "gzip"],
    ["br;q=0.5, gzip;q=0.9", "gzip"], ["gzip;q=0.4, deflate;q=0.8", "deflate"],
    ["deflate, identity;q=0", "deflate"], ["gzip;q=0, deflate;q=0", "identity"],
    ["br;q=invalid", "identity"], ["", "identity"], [null, "identity"],
    ["*;q=0", null], ["gzip, identity;q=0, br;q=0", "gzip"],
  ]) {
    assert.equal(playerTransferEncoding(accept), expected, accept);
  }
  assert.equal((await get({ "Accept-Encoding": "identity" })).status, 406);
  assert.equal((await get({ "Accept-Encoding": "gzip, identity;q=0" })).status, 406);
  const head = await HEAD(new Request(url + "?v=" + version, { method: "HEAD", headers: { "Accept-Encoding": "br" } }), context);
  assert.equal(head.body, null);
  assert.match(head.headers.get("cache-control"), /immutable/);
  const tag = head.headers.get("etag");
  const fresh = await get({ "Accept-Encoding": "br", "If-None-Match": "W/" + tag });
  assert.equal(fresh.status, 304);
  assert.equal(fresh.body, null);
  const stale = await get({ "Accept-Encoding": "br", "If-None-Match": '"old"' }, "?v=0000000000");
  assert.equal(stale.status, 200);
  assert.match(stale.headers.get("cache-control"), /must-revalidate/);
  assert.equal(stale.headers.get("content-type"), "model/gltf-binary");
  assert.equal(stale.headers.get("content-encoding"), "br");
  assert.match(stale.headers.get("vary"), /Accept-Encoding/i);
  const bytes = Buffer.from(await stale.arrayBuffer());
  assert.equal(Number(stale.headers.get("content-length")), bytes.length);
  assert.deepEqual(brotliDecompressSync(bytes), source);
  const encodedRange = await get({ Range: "bytes=1-2", "Accept-Encoding": "br" });
  assert.equal(encodedRange.status, 200);
  assert.deepEqual(brotliDecompressSync(Buffer.from(await encodedRange.arrayBuffer())), source);
  assert.equal((await GET(new Request(url), { params: Promise.resolve({ path: ["unknown.glb"] }) })).status, 404);
});

const origin = process.env.PLAYER_TRANSFER_TEST_URL;
test("Next serves native gzip and deflate and raw byte ranges over HTTP", { skip: !origin }, async () => {
  const file = files[0];
  const url = new URL("/models/player/" + file, origin);
  const source = await readFile(new URL("../../public/models/player/" + file, import.meta.url));
  const read = (headers) => new Promise((resolve, reject) => {
    httpGet(url, { headers }, async (response) => {
      try {
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) });
      } catch (error) { reject(error); }
    }).on("error", reject);
  });
  for (const [accept, coding, decode] of [
    ["gzip", "gzip", gunzipSync], ["gzip, identity;q=0", "gzip", gunzipSync],
    ["br;q=0.5, gzip", "gzip", gunzipSync], ["gzip;q=0.2, deflate", "deflate", inflateSync],
    ["deflate, identity;q=0", "deflate", inflateSync],
  ]) {
    const result = await read({ "Accept-Encoding": accept });
    assert.equal(result.status, 200);
    assert.equal(result.headers["content-encoding"], coding, accept);
    assert.match(result.headers.vary, /Accept-Encoding/i);
    assert.ok(result.body.length < source.length);
    assert.deepEqual(decode(result.body), source);
  }
  const range = await read({ "Accept-Encoding": "identity", Range: "bytes=8-23" });
  assert.equal(range.status, 206);
  assert.equal(range.headers["content-encoding"], undefined);
  assert.deepEqual(range.body, source.subarray(8, 24));
  const compressed = await read({ "Accept-Encoding": "gzip, identity;q=0", Range: "bytes=8-23" });
  assert.equal(compressed.status, 200);
  assert.deepEqual(gunzipSync(compressed.body), source);
});
