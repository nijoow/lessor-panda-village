import { NextResponse, type NextRequest } from "next/server";
import playerTransferFiles from "@/constants/playerTransferFiles.json";
import { playerTransferEncoding } from "@/lib/player/transferEncoding";

export const config = {
  matcher: ["/models/player/visitor-classic.glb", "/models/player/canon-stride-v9.2/:path*"],
};

export function proxy(request: NextRequest) {
  const file = request.nextUrl.pathname.slice("/models/player/".length);
  if (!playerTransferFiles.includes(file) || !["GET", "HEAD"].includes(request.method)) {
    return NextResponse.next();
  }
  const coding = playerTransferEncoding(request.headers.get("accept-encoding"));
  if (coding === "br") {
    const url = request.nextUrl.clone();
    url.pathname = "/api/player-model/" + file;
    return NextResponse.rewrite(url);
  }
  if (!coding) {
    return new Response(null, { status: 406, headers: { Vary: "Accept-Encoding", "Cache-Control": "no-store" } });
  }
  const headers = {
    Vary: "Accept-Encoding", "Content-Type": "model/gltf-binary",
    "Cache-Control": "public, max-age=0, must-revalidate",
  };
  if (coding === "identity") {
    headers["Cache-Control"] += ", no-transform";
    return NextResponse.next({ headers });
  }
  // Next's native static compressor prefers gzip even over a higher-weight deflate.
  const upstream = new Headers(request.headers);
  upstream.set("Accept-Encoding", coding);
  // These encodings are generated while streaming, so serve their whole representation.
  upstream.delete("range");
  upstream.delete("if-range");
  return NextResponse.next({ request: { headers: upstream }, headers });
}
