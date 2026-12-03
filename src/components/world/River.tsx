"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { RiverSpec } from "@/constants/world";
import { RIVER_SURFACE_Y } from "@/constants/world/riverbanks";

import { RIVER_BED_Y, buildRiverRibbon, reedStalkGeometry, riverbankProps } from "./environment/riverGeometry";
import { CulledInstances } from "./environment/CulledInstances";
import { createShorePebbleGeometry } from "./environment/stoneGeometry";

// U는 강을 가로지르고 V는 하류를 따른다. 반사는 물색 안에 칠해 야간 조명도 함께 받는다.
const buildFlowTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#82b7af";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Cool, soft-edged reflected masses between the banks. Wrap every mark at
  // the downstream tile boundary so scrolling cannot uncover a straight seam.
  for (const offset of [-512, 0, 512]) {
    ctx.save();
    ctx.translate(0, offset);
    for (const [x, y, width, reach] of [
      [24, 20, 59, 112], [148, 160, 53, 68], [234, 360, 87, 122], [68, 432, 49, 81],
    ]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(width, reach);
      const shadow = ctx.createRadialGradient(0, 0, 0.13, 0, 0, 1);
      shadow.addColorStop(0, "rgba(50,105,99,0.8)");
      shadow.addColorStop(1, "rgba(55,113,95,0)");
      ctx.fillStyle = shadow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    // From the footpath the current crosses the view. Broken glints stretch
    // downstream, with just enough thickness to survive the oblique camera.
    for (let group = 0; group < 13; group++) {
      const x = 16 + (group * 83) % 223, y = (group * 193) % 512;
      for (let stroke = 0; stroke < 3; stroke++) {
        const left = x + stroke * 7;
        const top = y + Math.sin(group * 1.3 + stroke * 3) * 17;
        const reach = 26 + (0.5 + 0.5 * Math.cos(group + stroke * 2.7)) * 67;
        const width = stroke === 1 ? 8 : 4;
        const bend = Math.sin(group + stroke * 0.7) * 4;
        ctx.fillStyle = stroke === 1 ? "rgba(234,244,210,0.86)" : "rgba(190,222,195,0.77)";
        ctx.beginPath();
        ctx.moveTo(left, top);
        ctx.bezierCurveTo(left + width + bend, top + reach * 0.2, left + width, top + reach * 0.7, left + bend, top + reach);
        ctx.bezierCurveTo(left + 1, top + reach * 0.68, left + bend, top + reach * 0.24, left, top);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 2;
  return texture;
};

function wetStoneMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 });
  material.onBeforeCompile = shader => {
    shader.uniforms.shoreWaterLevel = { value: RIVER_SURFACE_Y };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      varying float vShoreHeight;`).replace("#include <project_vertex>", `#include <project_vertex>
      vec4 shorePoint = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        shorePoint = instanceMatrix * shorePoint;
      #endif
      vShoreHeight = (modelMatrix * shorePoint).y;`);
    // A narrow damp margin above the water joins the polished submerged foot.
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      varying float vShoreHeight;
      uniform float shoreWaterLevel;`).replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      float dryStone = smoothstep(shoreWaterLevel + 0.008, shoreWaterLevel + 0.036, vShoreHeight);
      diffuseColor.rgb *= mix(vec3(0.61, 0.72, 0.72), vec3(1.0), dryStone);
      roughnessFactor *= mix(0.47, 1.0, dryStone);`);
  };
  return material;
}

const RiverRibbon = ({ river }: { river: RiverSpec }) => {
  const waterMaterial = useRef<THREE.MeshStandardMaterial>(null);
  const assets = useMemo(() => ({
    bedGeom: buildRiverRibbon(river, true),
    waterGeom: buildRiverRibbon(river, false),
    pebbleGeom: createShorePebbleGeometry(),
    quartzGeom: createShorePebbleGeometry(true),
    wetStoneMat: wetStoneMaterial(),
    stalkGeom: reedStalkGeometry(),
    headGeom: new THREE.CapsuleGeometry(0.052, 0.21, 2, 6),
    stoneMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 }),
    stalkMat: new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }),
    headMat: new THREE.MeshStandardMaterial({ color: "#91734d", roughness: 0.9 }),
    flowTex: buildFlowTexture(),
  }), [river]);
  const { bedGeom, waterGeom, flowTex } = assets;
  const { reeds, heads, stones, wetStones, stripedStones } = useMemo(() => riverbankProps(river, bedGeom), [river, bedGeom]);
  useEffect(() => () => Object.values(assets).forEach(asset => asset.dispose()), [assets]);

  useFrame((_, delta) => {
    const texture = waterMaterial.current?.map;
    if (texture) texture.offset.y = (texture.offset.y - delta * 0.012) % 1;
  });

  return (
    <group>
      {/* 강바닥 (모래빛) */}
      <mesh geometry={bedGeom} position={[0, RIVER_BED_Y, 0]} receiveShadow>
        <meshStandardMaterial vertexColors roughness={1} />
      </mesh>
      {/* 수면 */}
      <mesh geometry={waterGeom} position={[0, RIVER_SURFACE_Y, 0]} receiveShadow renderOrder={1}>
        <meshStandardMaterial
          ref={waterMaterial}
          vertexColors
          map={flowTex}
          transparent
          opacity={0.94}
          roughness={0.39}
          metalness={0}
        />
      </mesh>

      <CulledInstances name="riverside-reeds" records={reeds}
        geometry={assets.stalkGeom} material={assets.stalkMat} castShadow />
      <CulledInstances name="riverside-reed-heads" records={heads}
        geometry={assets.headGeom} material={assets.headMat} />
      <CulledInstances name="shore-stones" records={stones}
        geometry={assets.pebbleGeom} material={assets.stoneMat} receiveShadow />
      <CulledInstances name="shore-stones-wet" records={wetStones}
        geometry={assets.pebbleGeom} material={assets.wetStoneMat} receiveShadow />
      {stripedStones.length > 0 && <CulledInstances name="shore-stones-quartz" records={stripedStones}
        geometry={assets.quartzGeom} material={assets.stoneMat} receiveShadow />}
    </group>
  );
};

export const Rivers = ({ rivers }: { rivers: RiverSpec[] }) => (
  <group>
    {rivers.map((r, i) => (
      <RiverRibbon key={i} river={r} />
    ))}
  </group>
);
