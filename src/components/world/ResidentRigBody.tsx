'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { PlayerAnimType } from '@/constants/playerAnimations';
import { modelBodyOffset, type PlayerModelProfile } from '@/domain/player/modelProfile';

interface Props {
  scene: THREE.Object3D;
  profile: PlayerModelProfile;
  action: PlayerAnimType;
  castShadow?: boolean;
}

/** Retain imported hierarchy/bind matrices; own material copies prevent cross-peer edits. */
export const ResidentRigBody = ({
  scene,
  profile,
  action,
  castShadow = true,
}: Props) => {
  const materials = useMemo(() => {
    const copies = new Map<THREE.Material, THREE.Material>();
    scene.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        const materialList = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materialList) {
          if (!copies.has(material)) {
            copies.set(material, material.clone());
          }
        }
      }
    });
    return copies;
  }, [scene]);

  useEffect(() => {
    const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    scene.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        originals.set(node, node.material);
        node.material = Array.isArray(node.material)
          ? node.material.map((m) => materials.get(m)!)
          : materials.get(node.material)!;
        node.castShadow = castShadow;
        node.receiveShadow = castShadow;
        node.frustumCulled = false;
      }
    });
    return () => {
      for (const [mesh, material] of originals) {
        mesh.material = material;
      }
      for (const material of materials.values()) {
        material.dispose();
      }
    };
  }, [scene, materials, castShadow]);

  return (
    <group position={[0, modelBodyOffset(profile, action), 0]}>
      <group scale={profile.scale}>
        <primitive object={scene} dispose={null} />
      </group>
    </group>
  );
};
