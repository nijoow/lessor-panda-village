"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { DistanceCulledGroup } from "./DistanceCulledGroup";
import { pondBasin, pondPlants, pondRipples, pondShoreDetails } from "./environment/pondGeometry";

interface PondProps {
  position: [number, number, number];
  scale?: number;
}

export const Pond = ({ position, scale = 1 }: PondProps) => {
  const meshes = useMemo(() => ({
    bed: pondBasin(false), water: pondBasin(true),
    lilies: pondPlants(), shore: pondShoreDetails(), ripples: pondRipples(),
  }), []);
  useEffect(() => () => Object.values(meshes).forEach(g => g.dispose()), [meshes]);

  return (
    <DistanceCulledGroup center={[position[0], position[2]]}>
      <group position={position} scale={scale}>
        <mesh name="pond-bed" geometry={meshes.bed} renderOrder={1} receiveShadow>
          <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={0.98} />
        </mesh>
        <mesh name="pond-water" geometry={meshes.water} renderOrder={2} receiveShadow>
          <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={0.36} />
        </mesh>
        <mesh name="pond-shore-pebbles-and-sedges" geometry={meshes.shore} receiveShadow>
          <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.82} />
        </mesh>
        <mesh name="pond-water-lilies" geometry={meshes.lilies} castShadow receiveShadow>
          <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.73} />
        </mesh>
        <mesh name="pond-ripples" geometry={meshes.ripples} renderOrder={3}>
          <meshStandardMaterial vertexColors transparent depthWrite={false} opacity={0.68} roughness={0.53} />
        </mesh>
      </group>
    </DistanceCulledGroup>
  );
};
