import { Mesh, SkinnedMesh, type Object3D, type BufferGeometry } from "three";
import { GLTFLoader } from "three-stdlib";
import type { PlayerModelProfile } from "@/domain/player/modelProfile";

export type VisitorDetail = "near" | "medium" | "far";

export function visitorDetailAt(distanceSquared: number, previous: VisitorDetail): VisitorDetail {
  if (distanceSquared > (previous === "far" ? 47 ** 2 : 52 ** 2)) return "far";
  if (distanceSquared > (previous === "near" ? 30 ** 2 : 25 ** 2)) return "medium";
  return "near";
}

interface GeometryRequest {
  geometry?: BufferGeometry;
  retryAt: number;
}

// A LOD is optional. Keep the live animated mesh on screen during downloads and
// reuse the same GPU geometry across every peer that reaches this distance.
const requests = new Map<string, GeometryRequest>();
const loader = new GLTFLoader();

function requestGeometry(url: string, meshName: string) {
  const cached = requests.get(url);
  if (cached && (cached.geometry || cached.retryAt === Infinity || Date.now() < cached.retryAt)) {
    return cached.geometry;
  }
  const entry: GeometryRequest = { retryAt: Infinity };
  requests.set(url, entry);
  loader.loadAsync(url).then(({ scene }) => {
    const mesh = scene.getObjectByName(meshName);
    if (!(mesh instanceof Mesh)) throw new Error(`Missing visitor LOD node ${meshName}`);
    entry.geometry = mesh.geometry;
  }).catch(() => {
    entry.retryAt = Date.now() + 30_000;
  });
}

export function bindRemoteVisitorLod(body: Object3D | undefined, lods: PlayerModelProfile["remoteLods"]) {
  if (!(body instanceof SkinnedMesh) || !lods) return null;
  const near = body.geometry;
  let detail: VisitorDetail = "near";
  return (distanceSquared: number) => {
    detail = visitorDetailAt(distanceSquared, detail);
    // Only geometry changes. Bind matrices, material, animated bones and mixer stay on the clone.
    if (detail === "near") body.geometry = near;
    else {
      const geometry = requestGeometry(lods[detail], lods.meshName);
      body.geometry = geometry ?? (detail === "far" ? requests.get(lods.medium)?.geometry : undefined) ?? near;
    }
    return detail;
  };
}
