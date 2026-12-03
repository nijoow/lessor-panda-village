"use client";

import { memo, Suspense, useEffect, useMemo } from "react";
import * as THREE from "three";
import { VillageForestTrees } from "./VillageForestTrees";
import { CloudBanks } from "./CloudBanks";
import { BroadleafTrees } from "./BroadleafTrees";
import { buildWildflowers, type WildflowerKind } from "./wildflowerGeometry";
import { buildFencePost, buildFenceRail } from "./walkFurnitureGeometry";
import { Pond } from "../Pond";
import { Rivers } from "../River";
import {
  BENCHES,
  PONDS,
  LANDMARK_TREES,
  SIGNS,
  BRIDGES,
  RIVERS,
} from "@/constants/world";
import { createBoulderGeometry, createTrailStoneGeometry } from "./stoneGeometry";
import {
  ROCK_RECORDS, TRAIL_STONES,
  PEBBLE_RECORDS,
  FLOWER_RECORDS,
  FENCE_POST_RECORDS,
  FENCE_RAIL_RECORDS,
} from "./placements";
import {
  AncientTree,
  Bench,
  Signpost,
  Bridge,
} from "./Structures";
import { createGroundCoverGeometry, type GroundCoverKind } from "./grassGeometry";
import { GROUND_COVER_RECORDS } from "./grassPlacements";
import { CulledInstances } from "./CulledInstances";

// ---------- 정적 배경 (낮/밤과 무관하므로 memo로 리렌더 차단) ----------
export const StaticScenery = memo(function StaticScenery() {
  // 인스턴스용 공통 지오메트리 & 마테리얼 생성
  const resources = useMemo(() => ({
    rockGeoms: [0, 1, 2].map(createBoulderGeometry),
    trailGeoms: [0, 1, 2].map(createTrailStoneGeometry),
    flowerGeoms: { daisies: buildWildflowers("daisies"), violets: buildWildflowers("violets") },
    fenceGeoms: { post: buildFencePost(), rail: buildFenceRail() },
    coverGeoms: {
      meadow: createGroundCoverGeometry("meadow"), sedge: createGroundCoverGeometry("sedge"),
      understory: createGroundCoverGeometry("understory"), litter: createGroundCoverGeometry("litter"),
    },
    clutterGeoms: { pebble: new THREE.IcosahedronGeometry(0.16, 0) },
    materials: {
      stone: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }),
      plants: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
      timber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
      pebble: new THREE.MeshStandardMaterial({ color: "#a89f8d", roughness: 1 }),
    },
  }), []);
  useEffect(() => () => {
    for (const group of Object.values(resources))
      for (const resource of Object.values(group)) resource.dispose();
  }, [resources]);
  const { materials, clutterGeoms, coverGeoms, flowerGeoms, fenceGeoms, rockGeoms, trailGeoms } = resources;

  return (
    <group>
      <VillageForestTrees />
      <BroadleafTrees />
      {(Object.keys(coverGeoms) as GroundCoverKind[]).map(kind => (
        <CulledInstances key={kind} name={`grass-${kind}`} records={GROUND_COVER_RECORDS[kind]}
          geometry={coverGeoms[kind]} material={materials.plants} receiveShadow />
      ))}
      <CulledInstances
        name="path-pebbles"
        records={PEBBLE_RECORDS}
        geometry={clutterGeoms.pebble}
        material={materials.pebble}
      />

      <Suspense fallback={null}><CloudBanks /></Suspense>

      {LANDMARK_TREES.map((t, i) => (
        <AncientTree key={i} placement={t} />
      ))}

      {PONDS.map((p, i) => (
        <Pond key={i} position={[p.x, 0, p.z]} scale={p.scale} />
      ))}

      <Rivers rivers={RIVERS} />

      {BRIDGES.map((b, i) => (
        <Bridge key={i} bridge={b} />
      ))}

      {/* 대나무는 수확 반응형이라 BambooField(별도 컴포넌트)에서 렌더 */}

      {BENCHES.map((b, i) => (
        <Bench key={i} position={[b.x, 0, b.z]} rotation={b.rotation} sharedWithRepa={b.sharedWithRepa} />
      ))}

      {SIGNS.map((s, i) => (
        <Signpost key={i} sign={s} />
      ))}

      {ROCK_RECORDS.map((records, i) => (
        <CulledInstances key={i} name={`boulders-${i}`} records={records}
          geometry={rockGeoms[i]} material={materials.stone} castShadow receiveShadow />
      ))}
      {TRAIL_STONES.map((records, i) => (
        <CulledInstances key={i} name={`trail-stones-${i}`} records={records}
          geometry={trailGeoms[i]} material={materials.stone} receiveShadow />
      ))}
      {(Object.keys(flowerGeoms) as WildflowerKind[]).map(kind => (
        <CulledInstances key={kind} name={`wildflowers-${kind}`} records={FLOWER_RECORDS[kind]}
          geometry={flowerGeoms[kind]} material={materials.plants} receiveShadow />
      ))}

      <CulledInstances
        name="fence-posts"
        records={FENCE_POST_RECORDS}
        geometry={fenceGeoms.post}
        material={materials.timber}
        castShadow
      />
      <CulledInstances
        name="fence-rails"
        records={FENCE_RAIL_RECORDS}
        geometry={fenceGeoms.rail}
        material={materials.timber}
        castShadow
      />
    </group>
  );
});
