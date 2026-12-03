import * as THREE from "three";
import { mergeBufferGeometries } from "three-stdlib";
import type { BridgePlacement } from "@/constants/world/types";
import { bridgeDeckHeight } from "@/constants/world/riverbanks";

// Deck, rails and piles are static and share one vertex-coloured material.
export function buildBridgeGeometry({ length, width }: BridgePlacement) {
  const parts: THREE.BufferGeometry[] = [];
  const plankCount = Math.ceil(length / 0.52);
  const spacing = length / plankCount;
  const top = (x: number) => bridgeDeckHeight(length, x);
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, angle: number, tint: string) => {
    const part = new THREE.BoxGeometry(w, h, d);
    const color = new THREE.Color(tint);
    const colors = new Float32Array(part.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(part.rotateZ(angle).translate(x, y, z));
  };
  const beam = (x1: number, x2: number, z: number, offset: number, height: number, depth: number, tint: string, gap = 0) => {
    const dy = top(x2) - top(x1);
    box((x1 + x2) / 2, (top(x1) + top(x2)) / 2 + offset, z,
      Math.hypot(x2 - x1, dy) - gap, height, depth, Math.atan2(dy, x2 - x1), tint);
  };
  const tints = ["#b48757", "#bd9163", "#a87b50", "#b68a60"];
  for (let i = 0; i < plankCount; i++) {
    const x = -length / 2 + i * spacing;
    beam(x, x + spacing, 0, -0.065, 0.13, width, tints[i % tints.length], 0.016);
  }
  const posts = [-0.45, -0.23, 0, 0.23, 0.45].map(t => t * length);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 - 0.06);
    posts.forEach((x, i) => {
      box(x, top(x) + 0.36, z, 0.17, 1.08, 0.18, 0, "#886241");
      box(x, top(x) + 0.91, z, 0.22, 0.075, 0.23, 0, "#c19966");
      // Peg projects through the rail tenon and remains visible from the bank.
      box(x, top(x) + 0.70, z + side * 0.095, 0.072, 0.07, 0.035, 0, "#684e38");
      if (i === 0) return;
      beam(posts[i - 1], x, z, 0.70, 0.13, 0.13, "#a57b4f");
      beam(posts[i - 1], x, z, -0.16, 0.22, 0.20, "#805e43");
    });
    for (const fraction of [-0.31, 0.31]) {
      const x = length * fraction;
      const beamBottom = top(x) - 0.22;
      box(x, beamBottom - 0.24, z, 0.30, 0.50, 0.31, 0, "#84674b");
      // Low masonry shoes seat the timber bents on the river bed.
      box(x, beamBottom - 0.49, z, 0.52, 0.19, 0.47, 0, "#ada487");
      box(x + 0.035, beamBottom - 0.66, z, 0.65, 0.20, 0.58, 0.025, "#928d78");
    }
  }
  for (const fraction of [-0.31, 0.31]) {
    const x = length * fraction;
    box(x, top(x) - 0.22, 0, 0.235, 0.17, width + 0.22, 0, "#926c4c");
  }
  const merged = mergeBufferGeometries(parts, false)!;
  parts.forEach(part => part.dispose());
  return merged;
}
