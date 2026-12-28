import * as THREE from "three";
import { petalCoursePoint } from "@/constants/world/petalLanding";
import { createFlowerHeadGeometry } from "./geometry";
import { mergeTintedParts, type TintedPart } from "./tintedGeometry";

function twig(from: number[], to: number[], radius: number) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const axis = b.clone().sub(a);
  const rod = new THREE.CylinderGeometry(radius * 0.84, radius, axis.length(), 7);
  rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()));
  return rod.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

// A folded surface, cut down the midrib. The petal ends in two unequal lobes.
function blade(length: number, width: number, sail = false) {
  const positions: number[] = [], indices: number[] = [];
  const across = sail ? 8 : 2;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const edge = sail ? Math.sin(Math.PI * t * 0.81) * t ** 0.55 : Math.sin(Math.PI * t) ** 0.8;
    for (let j = 0; j <= across; j++) {
      const side = (j / across) * 2 - 1;
      const x = side * width * edge;
      if (sail) {
        const rim = 0.08 * Math.sin(Math.PI * Math.abs(side)) - 0.11 * side ** 2 - 0.032 * Math.exp(-14 * side ** 2);
        positions.push(x + 0.09 * t * t, length * t + rim * t ** 5,
          0.17 * Math.sin(t * Math.PI) - 0.09 * t + 0.13 * side ** 2 * edge);
      } else {
        positions.push(x, 0.135 * edge * Math.abs(side) + 0.085 * (2 * t - 1) ** 2, length * (t - 0.5));
      }
    }
    if (!i) continue;
    const row = across + 1;
    for (let side = 0; side < across; side++) {
      const j = (i - 1) * row + side;
      indices.push(j, j + row, j + 1, j + 1, j + row, j + row + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function makePlayablePetalBoat() {
  return mergeTintedParts([
    [blade(1.04, 0.31), "#5c8047"],
    [blade(0.88, 0.22).rotateY(0.08).translate(0, 0.036, -0.025), "#b3c77c"],
    [twig([0, 0.056, -0.42], [0, 0.057, 0.41], 0.017), "#d5d7a0"],
    [blade(0.83, 0.40, true).rotateY(-0.28).translate(0, 0.048, 0.02), "#d76b89"],
    [blade(0.62, 0.31, true).rotateY(0.92).translate(0.005, 0.065, 0.04), "#ffbab1"],
    [createFlowerHeadGeometry().scale(0.97, 1, 0.97).translate(-0.015, 0.10, -0.23), "#ffdfc5"],
    [new THREE.IcosahedronGeometry(0.046, 1).scale(1, 0.70, 1).translate(-0.015, 0.13, -0.23), "#d9a255"],
  ]);
}

function pennant(width: number, height: number) {
  const geom = new THREE.BufferGeometry();
  // Cloth faces the launch bank. A folded trailing corner catches an edge light.
  geom.setAttribute("position", new THREE.Float32BufferAttribute([
    0, height, 0, 0, height * 0.46, 0, 0.055, height * 0.75, width * 0.52,
    0, height * 0.91, width * 0.52, -0.045, height * 0.76, width,
  ], 3));
  geom.setIndex([0, 1, 2, 0, 2, 3, 2, 4, 3]);
  geom.computeVertexNormals();
  return geom;
}

export function makeLaunchBank() {
  const parts: TintedPart[] = [];
  for (let i = 0; i <= 12; i++) {
    const p = petalCoursePoint(i / 12, 0);
    // Step boards run along the dry lip, level enough to walk over.
    const wood = ["#b08a62", "#c29a72", "#b89167"];
    parts.push([new THREE.BoxGeometry(0.98 + 0.065 * Math.sin(i * 2), 0.085, 0.38)
      .rotateY(-0.04 + 0.023 * Math.sin(i)).translate(p.x + 0.97, 0.11, p.z), wood[i % 3]]);
  }
  // Narrow runners are visible in the joints between the weathered boards.
  const first = petalCoursePoint(0, 0), last = petalCoursePoint(1, 0);
  for (const side of [-0.29, 0.29]) {
    parts.push([twig([first.x + 0.97 + side, 0.06, first.z - 0.09],
      [last.x + 0.97 + side, 0.06, last.z + 0.09], 0.07), "#81684a"]);
  }
  for (const end of [0, 1]) {
    const p = petalCoursePoint(end, 0);
    const x = p.x + 0.44;
    const height = end === 1 ? 1.24 : 0.58;
    parts.push([twig([x, 0, p.z], [x - 0.04, height, p.z], 0.055), "#986741"]);
    for (const y of [height - 0.12, height - 0.17]) {
      parts.push([new THREE.TorusGeometry(0.053, 0.014, 4, 10).rotateX(Math.PI / 2)
        .translate(x - 0.035, y, p.z), "#edce99"]);
    }
    if (end === 1) {
      parts.push([pennant(-0.57, height).translate(x - 0.04, -0.06, p.z), "#b95e72"]);
      parts.push([createFlowerHeadGeometry().scale(0.64, 0.65, 0.64).rotateZ(-Math.PI / 2)
        .translate(x + 0.01, 0.92, p.z - 0.16), "#fff0cd"]);
    }
  }
  return mergeTintedParts(parts);
}

export function makePetalBasket() {
  const parts: TintedPart[] = [];
  // A dipped front lip lets the leaf run into this open collection basket.
  for (let i = 0; i < 4; i++) {
    const r = 0.34 + i * 0.05;
    parts.push([new THREE.TorusGeometry(r, i === 3 ? 0.042 : 0.025, 5, 30)
      .rotateX(Math.PI / 2).scale(0.9, 1, 1).rotateZ(-0.28).translate(0, -0.09 + i * 0.064, 0),
      i % 2 ? "#d5a275" : "#9d6a4a"]);
  }
  for (let i = -2; i <= 2; i++) {
    const across = i * 0.105, reach = Math.sqrt(0.32 ** 2 - across ** 2);
    parts.push([twig([-reach, -0.057, across], [reach, -0.065, across], 0.024), "#bb8a5b"],
      [twig([across, -0.063, -reach], [across, -0.07, reach], 0.023), "#ab7954"]);
  }
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * i / 6, x = Math.cos(a), z = Math.sin(a);
    parts.push([twig([x * 0.29, -0.105 - x * 0.08, z * 0.34],
      [x * 0.44, 0.119 - x * 0.12, z * 0.49], 0.024), "#c59062"]);
  }
  const handle = Array.from({ length: 11 }, (_, i) => {
    const angle = i * Math.PI / 10;
    return new THREE.Vector3(-0.18 - 0.12 * Math.sin(angle), 0.16 + 1.0 * Math.sin(angle), 0.46 * Math.cos(angle));
  });
  parts.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(handle), 18, 0.051, 6, false), "#aa714b"]);
  for (const side of [-1, 1]) {
    parts.push([pennant(side * 0.47, 0.78).rotateZ(0.14 * side)
      .translate(-0.24, 0.15, side * 0.32), "#bd526f"]);
  }
  parts.push([createFlowerHeadGeometry().scale(1.38, 1.1, 1.38).rotateZ(-Math.PI / 2)
    .translate(-0.23, 1.10, -0.02), "#ffe1c8"]);
  parts.push([new THREE.IcosahedronGeometry(0.043, 1).scale(0.7, 1, 1)
    .translate(-0.203, 1.10, -0.02), "#daad5f"]);
  return mergeTintedParts(parts);
}
