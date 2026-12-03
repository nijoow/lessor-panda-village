import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import playerTransferFiles from "@/constants/playerTransferFiles.json";
import { playerTransferEncoding } from "@/lib/player/transferEncoding";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
type Transfer = { sha256: string; brPath: string; brSha256: string; brSize: number };
let productionIndex: Record<string, Transfer> | undefined;

async function readIndex(): Promise<Record<string, Transfer>> {
  if (productionIndex) return productionIndex;
  const index = JSON.parse(await readFile(".model-transfer/index.json", "utf8"));
  if (process.env.NODE_ENV === "production") productionIndex = index;
  return index;
}

async function serve(request: Request, context: Context) {
  const file = (await context.params).path.join("/");
  if (!playerTransferFiles.includes(file)) return new Response(null, { status: 404 });
  const headers = new Headers({ Vary: "Accept-Encoding" });
  if (playerTransferEncoding(request.headers.get("accept-encoding")) !== "br") {
    headers.set("Cache-Control", "no-store");
    return new Response(null, { status: 406, headers });
  }

  const entry = (await readIndex())[file];
  const etag = '"' + entry.brSha256 + '"';
  const version = new URL(request.url).searchParams.get("v") ?? "";
  const versioned = process.env.NODE_ENV === "production"
    && /^[a-f0-9]{10,64}$/.test(version) && entry.sha256.startsWith(version);
  headers.set("Cache-Control", versioned
    ? "public, max-age=31536000, immutable, no-transform"
    : "public, max-age=0, must-revalidate, no-transform");
  headers.set("ETag", etag);
  headers.set("Content-Type", "model/gltf-binary");
  headers.set("Content-Encoding", "br");
  // An isolated slice of a Brotli stream cannot be decoded. Always serve it whole.
  headers.set("Accept-Ranges", "none");
  const validators = (request.headers.get("if-none-match") ?? "").split(",");
  if (validators.some((tag) => tag.trim() === "*" || tag.trim().replace(/^W\//, "") === etag)) {
    return new Response(null, { status: 304, headers });
  }
  headers.set("Content-Length", String(entry.brSize));
  if (request.method === "HEAD") return new Response(null, { headers });

  const stream = createReadStream(entry.brPath);
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { headers });
}

export { serve as GET, serve as HEAD };
