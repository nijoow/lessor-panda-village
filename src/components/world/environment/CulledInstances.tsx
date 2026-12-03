"use client";

import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { RootState } from "@react-three/fiber";
import { worldFrameState } from "@/runtime/worldFrameState";
import { type StaticInstanceRecord } from "./instanceData";
import { CullingCheckpoint, getFogFar, fogSphereVisible } from "@/lib/rendering/culling";

interface CulledInstancesProps {
  name: string;
  records: readonly StaticInstanceRecord[];
  capacity?: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Camera-to-root distance in metres, inclusive at the near edge and exclusive at the far edge. */
  distanceRange?: readonly [number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * 정적 인스턴스의 행렬을 카메라 근처 레코드만 앞쪽 슬롯으로 압축한다.
 * draw call은 타입당 하나로 유지하면서 안개 밖 정점은 GPU에 보내지 않는다.
 */
export const CulledInstances = ({
  name,
  records,
  capacity = records.length,
  geometry,
  material,
  distanceRange,
  castShadow = false,
  receiveShadow = false,
}: CulledInstancesProps) => {
  const lastVisible = useRef<number[] | null>(null);
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const checkpoint = useRef(new CullingCheckpoint());
  const { camera, scene, gl } = useThree();
  const point = useRef(new THREE.Vector3());
  const spheres = useMemo(() => {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return records.map((record) =>
      geometry.boundingSphere!.clone().applyMatrix4(record.matrix),
    );
  }, [geometry, records]);

  const updateInstances = useCallback(
    (state: Pick<RootState, "camera" | "scene" | "gl">) => {
      const mesh = meshRef.current;
      if (!mesh) return;

      const fogFar = getFogFar(state.scene);
      state.camera.updateMatrixWorld();
      const shadowCaster = castShadow && state.gl.shadowMap.enabled;
      // The light can see casters outside the player's camera. Retain those
      // instances whenever the renderer is producing or caching shadows.
      checkpoint.current.capture(state.camera, fogFar, !shadowCaster);
      const visibleIndices: number[] = [];
      records.forEach((record, index) => {
        if (distanceRange) {
          const eye = state.camera.position;
          const distanceSq = (record.x - eye.x) ** 2 + (record.z - eye.z) ** 2 + (record.matrix.elements[13] - eye.y) ** 2;
          if (distanceSq < distanceRange[0] ** 2 || distanceSq >= distanceRange[1] ** 2) return;
        }
        const sphere = spheres[index];
        point.current
          .copy(sphere.center)
          .applyMatrix4(state.camera.matrixWorldInverse);
        if (fogSphereVisible(-point.current.z, sphere.radius, fogFar) && checkpoint.current.includesSphere(sphere))
          visibleIndices.push(index);
      });
      // Orbiting inside the same fog range must not re-upload every static mesh
      // or invalidate a cached shadow map when its caster list did not change.
      const previous = lastVisible.current;
      if (
        previous &&
        previous.length === visibleIndices.length &&
        previous.every((index, slot) => index === visibleIndices[slot])
      )
        return;
      lastVisible.current = visibleIndices;
      visibleIndices.forEach((index, slot) => {
        const record = records[index];
        mesh.setMatrixAt(slot, record.matrix);
        if (record.color) mesh.setColorAt(slot, record.color);
      });
      const visibleCount = visibleIndices.length;
      if (shadowCaster) worldFrameState.invalidateShadows();
      mesh.count = visibleCount;
      mesh.visible = visibleCount > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

      // InstancedMesh의 기본 boundingSphere는 이전 count를 기억할 수 있다.
      // 압축한 목록 기준으로 다시 계산해야 Three의 frustum culling도 안전하다.
      mesh.boundingSphere = null;
      if (visibleCount > 0) mesh.computeBoundingSphere();
    },
    [records, spheres, castShadow, distanceRange],
  );

  useLayoutEffect(() => {
    lastVisible.current = null;
    meshRef.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    updateInstances({ camera, scene, gl });
  }, [camera, scene, gl, updateInstances]);

  useFrame((state) => {
    if (checkpoint.current.needsUpdate(state.camera, getFogFar(state.scene), !(castShadow && state.gl.shadowMap.enabled)))
      updateInstances(state);
  });

  return (
    <instancedMesh
      ref={meshRef}
      name={name}
      args={[geometry, material, capacity]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  );
};
