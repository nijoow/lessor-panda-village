import * as THREE from "three";
import { mergeBufferGeometries } from "three-stdlib";

export type TintedPart = [THREE.BufferGeometry, string];

export function mergeTintedParts(parts: TintedPart[]) {
  const textured = parts.every(([part]) => part.hasAttribute("uv"));
  const geometry = parts.map(([part, tint]) => {
    const surface = part.index ? part.toNonIndexed() : part;
    if (surface !== part) part.dispose();
    if (!textured) surface.deleteAttribute("uv");
    const colors = new Float32Array(surface.attributes.position.count * 3);
    const color = new THREE.Color(tint);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    surface.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return surface;
  });
  const merged = mergeBufferGeometries(geometry, false)!;
  geometry.forEach(part => part.dispose());
  return merged;
}
