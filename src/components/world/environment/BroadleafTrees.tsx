"use client";

import { useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import { Mesh, MeshStandardMaterial } from "three";
import assets from "@/constants/assets.json";
import { CulledInstances } from "./CulledInstances";
import { BROADLEAF_STANDS } from "./placements";
import { treeSightMaterial } from "./treeSightMaterial";

const { detailDistance } = assets.broadleaf;
const levels = [
  { suffix: "", distanceRange: [0, detailDistance] },
  { suffix: "Far", distanceRange: [detailDistance, Infinity] },
] as const;

export function BroadleafTrees() {
  const { scenes } = useGLTF(assets.broadleaf.url);
  const parts = useMemo(() => levels.flatMap(({ suffix, distanceRange }, level) =>
    assets.broadleaf.forms.flatMap((form, i) => ["Wood", "Foliage"].map(part => {
      const name = form + part + suffix;
      const mesh = scenes[level].getObjectByName(name);
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial))
        throw new Error("Invalid village broadleaf mesh: " + name);
      return {
        name, records: BROADLEAF_STANDS[i], distanceRange, geometry: mesh.geometry,
        material: treeSightMaterial(mesh.geometry, mesh.material),
      };
    }))), [scenes]);
  // Only the sight shader materials are local. The GLTF cache owns all maps and geometry.
  useEffect(() => () => parts.forEach(({ material }) => material.dispose()), [parts]);
  return parts.map(part => <CulledInstances key={part.name} {...part} castShadow receiveShadow />);
}

useGLTF.preload(assets.broadleaf.url);
