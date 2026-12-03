'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { PlayerAnimType } from '@/constants/playerAnimations';
import { modelBodyOffset, type PlayerModelProfile } from '@/domain/player/modelProfile';

interface Props {
  scene: THREE.Object3D;
  profile: PlayerModelProfile;
  action: PlayerAnimType;
  sittingAdjustment: number;
  nightFill?: boolean;
  plainTail?: boolean;
  castShadow?: boolean;
}

/** Retain imported hierarchy/bind matrices; own material copies prevent cross-peer edits. */
export const ReviewCandidateBody = ({
  scene,
  profile,
  action,
  sittingAdjustment,
  nightFill = false,
  plainTail = false,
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

  useEffect(() => {
    for (const material of materials.values()) {
      if (material instanceof THREE.MeshStandardMaterial) {
        // Small texture-colored floor for night readability; scene lighting and source GLB stay intact.
        material.emissive.set(nightFill ? '#ffffff' : '#000000');
        material.emissiveMap = material.map;
        material.emissiveIntensity = nightFill ? 0.08 : 0;
        material.needsUpdate = true;
      }
    }
  }, [materials, nightFill]);

  useEffect(() => {
    if (!plainTail) return;
    const restore: Array<() => void> = [];
    for (const material of materials.values()) {
      if (!(material instanceof THREE.MeshStandardMaterial) || !material.map) continue;
      const original = material.onBeforeCompile;
      const cacheKey = material.customProgramCacheKey;
      const key = cacheKey.call(material);
      material.onBeforeCompile = (shader, renderer) => {
        original.call(material, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
          #include <map_fragment>
          #ifdef USE_MAP
            vec2 atlasPixel = vMapUv * 2048.0;
            if (atlasPixel.x >= 975.0 && atlasPixel.x <= 2040.0 &&
                atlasPixel.y >= 1163.0 && atlasPixel.y <= 1469.0) {
              diffuseColor.rgb = vec3(0.68, 0.38, 0.16);
            }
          #endif
        `);
      };
      material.customProgramCacheKey = () => key + "-plain-tail";
      material.needsUpdate = true;
      restore.push(() => {
        material.onBeforeCompile = original;
        material.customProgramCacheKey = cacheKey;
        material.needsUpdate = true;
      });
    }
    return () => restore.forEach(reset => reset());
  }, [materials, plainTail]);

  return (
    <group position={[0, modelBodyOffset(profile, action, sittingAdjustment), 0]}>
      <group scale={profile.scale}>
        <primitive object={scene} dispose={null} />
      </group>
    </group>
  );
};
