'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useGroundTap } from '@/hooks/useGroundTap';
import { useDayNightCycle } from '@/hooks/useDayNightCycle';
import {
  buildWorkshopFloor,
  buildWorkshopShell,
  buildWorkshopTextiles,
} from './workshop/architectureGeometry';
import {
  buildWorkshopAccents,
  buildWorkshopFurniture,
  buildWorkshopGlass,
  buildWorkshopLampShade,
} from './workshop/furnitureGeometry';
import { WorkshopAtmosphere } from './workshop/WorkshopAtmosphere';

interface Props {
  inputLocked: boolean;
  isNight?: boolean;
}

export const Workshop = ({ inputLocked, isNight: nightOverride }: Props) => {
  const tap = useGroundTap(inputLocked);
  const cycleIsNight = useDayNightCycle();
  const isNight = nightOverride ?? cycleIsNight;

  const resources = useMemo(() => {
    const floor = buildWorkshopFloor();
    const shell = buildWorkshopShell();
    const textiles = buildWorkshopTextiles();
    const furniture = buildWorkshopFurniture();
    const accents = buildWorkshopAccents();
    const glass = buildWorkshopGlass();
    const lampShade = buildWorkshopLampShade();

    const floorMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.02,
    });
    const shellMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    });
    const textileMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const furnitureMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.36,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    return {
      floor,
      shell,
      textiles,
      furniture,
      accents,
      glass,
      lampShade,
      floorMat,
      shellMat,
      textileMat,
      furnitureMat,
      accentMat,
      glassMat,
    };
  }, []);

  useEffect(
    () => () => {
      for (const resource of Object.values(resources)) {
        resource.dispose();
      }
    },
    [resources],
  );

  return (
    <>
      <WorkshopAtmosphere isNight={isNight} lampShadeGeometry={resources.lampShade} />

      <mesh
        name="작업실 마루"
        geometry={resources.floor}
        material={resources.floorMat}
        receiveShadow
        {...tap}
      />

      <mesh
        name="작업실 벽체와 문"
        geometry={resources.shell}
        material={resources.shellMat}
        castShadow
        receiveShadow
      />

      <mesh
        name="작업실 직물 소품"
        geometry={resources.textiles}
        material={resources.textileMat}
        castShadow
        receiveShadow
      />

      <mesh
        name="작업실 가구와 공예품"
        geometry={resources.furniture}
        material={resources.furnitureMat}
        castShadow
        receiveShadow
      />

      <mesh
        name="작업실 도자기와 금속 장식"
        geometry={resources.accents}
        material={resources.accentMat}
        castShadow
        receiveShadow
      />

      <mesh
        name="작업실 유리와 물자국"
        geometry={resources.glass}
        material={resources.glassMat}
      />
    </>
  );
};

export default Workshop;
