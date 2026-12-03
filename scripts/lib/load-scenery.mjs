import { readFile } from "node:fs/promises";
import { GLTFLoader, MeshoptDecoder } from "three-stdlib";

// Decode geometry with the same loader and decoder as the village. Node needs a
// bitmap stand-in for embedded maps and an Image constructor for the WebP feature probe.
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
globalThis.Image ??= class {
  height = 1;
  set src(_url) { queueMicrotask(() => this.onload?.()); }
};

const decoder = typeof MeshoptDecoder === "function" ? MeshoptDecoder() : MeshoptDecoder;
export async function loadScenery(path) {
  const bytes = await readFile(path);
  const loader = new GLTFLoader().setMeshoptDecoder(decoder);
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
}
