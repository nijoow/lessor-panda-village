"use client";

import { useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import { Mesh, MeshStandardMaterial } from "three";
import assets from "@/constants/assets.json";
import { CulledInstances } from "./CulledInstances";
import { FOREST_STANDS } from "./forestPlacements";
import { treeSightMaterial } from "./treeSightMaterial";

export function VillageForestTrees() {
  const { scenes } = useGLTF(assets.forest.url);
  const parts = useMemo(() => FOREST_STANDS.flatMap(({ form, records, detailDistance }) =>
    scenes.flatMap((scene, level) => {
      const distanceRange: readonly [number, number] = level ? [detailDistance, Infinity] : [0, detailDistance];
      return ["Wood", "Foliage"].map(part => {
        const name = form + part + (level ? "Far" : "");
        const mesh = scene.getObjectByName(name);
        if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial))
          throw new Error("Invalid village forest mesh: " + name);
        return { name, records, distanceRange, geometry: mesh.geometry, material: treeSightMaterial(mesh.geometry, mesh.material) };
      });
    })), [scenes]);
  useEffect(() => () => parts.forEach(({ material }) => material.dispose()), [parts]);
  return parts.map(part => <CulledInstances key={part.name} {...part} castShadow receiveShadow />);
}

useGLTF.preload(assets.forest.url);
