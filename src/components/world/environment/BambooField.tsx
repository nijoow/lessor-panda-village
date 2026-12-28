"use client";

import { windHillHeight } from "@/constants/world/windPass";
import { useEffect, useMemo } from "react";
import { DoubleSide, FrontSide } from "three";
import { ZONES, type BambooPlacement } from "@/constants/world";
import { useGraphicsStore } from "@/stores/graphicsStore";
import { useHarvestStore } from "@/stores/harvestStore";
import { BAMBOO_FORMS, bambooDimensions, createBambooGeometry } from "./bambooGeometry";
import { CulledInstances } from "./CulledInstances";
import { staticInstance } from "./instanceData";
import { treeSightMaterial } from "./treeSightMaterial";

function stalkInstance(stalk: BambooPlacement, neighbors: BambooPlacement[], id: number) {
  // Each authored root clump opens like a fan, with smaller canes at its feet.
  // No root moves from its collision cylinder or harvest interaction.
  const clump = neighbors.filter(other => Math.hypot(other.x - stalk.x, other.z - stalk.z) < 2.05);
  const dx = stalk.x - clump.reduce((total, other) => total + other.x, 0) / clump.length;
  const dz = stalk.z - clump.reduce((total, other) => total + other.z, 0) / clump.length;
  const turn = Math.atan2(-dz, dx) + 0.46 * Math.sin(id * 2.33);
  const { form, yScale } = bambooDimensions(stalk.height);
  const width = 0.93 + 0.10 * Math.sin(id * 1.78);
  const lean = Math.min(Math.hypot(dx, dz), 1) * (form === "young" ? 0.12 : 0.055);
  const record = staticInstance({
    position: [stalk.x, windHillHeight(stalk.x, stalk.z), stalk.z], rotation: [0, turn, -lean], scale: [width, yScale, width],
    color: ["#ffffff", "#ecf2dc", "#f8ebcf", "#e5eedd"][id % 4],
  });
  return { id, form, record };
}

const groves = (() => {
  let harvestId = 0;
  return ZONES.flatMap(zone => {
    if (!zone.bamboo?.length) return [];
    const neighbors = zone.bamboo;
    const stalks = neighbors.map(b => stalkInstance(b, neighbors, harvestId++));
    return BAMBOO_FORMS.map(form => ({
      name: `${zone.id}-bamboo-${form}`, form, stalks: stalks.filter(s => s.form === form),
    }));
  });
})();

export function BambooField() {
  const harvested = useHarvestStore(s => s.harvestedIds);
  const lowDetail = useGraphicsStore(s => s.quality === "low");
  const batches = useMemo(() => {
    const hidden = new Set(harvested);
    return groves.map(group => ({ ...group,
      records: group.stalks.filter(s => !hidden.has(s.id)).map(s => s.record),
    }));
  }, [harvested]);
  const assets = useMemo(() => new Map(BAMBOO_FORMS.map(form => {
    const geometry = createBambooGeometry(form, lowDetail);
    const material = treeSightMaterial(geometry, { vertexColors: true, roughness: 0.87,
      side: DoubleSide, shadowSide: FrontSide });
    return [form, { geometry, material }];
  })), [lowDetail]);
  useEffect(() => () => assets.forEach(({ geometry, material }) => {
    geometry.dispose();
    material.dispose();
  }), [assets]);

  return batches.map(({ name, form, stalks, records }) => (
    <CulledInstances key={name} name={name} capacity={stalks.length} records={records}
      {...assets.get(form)!} castShadow receiveShadow />
  ));
}
