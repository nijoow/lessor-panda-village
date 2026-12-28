'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGraphicsStore } from '@/stores/graphicsStore';
import { GRAPHICS_PRESETS } from '@/constants/rendering';
import { worldFrameState } from '@/runtime/worldFrameState';
import {
  BACK_WALL_Z,
  LAMP_SHADE_POS,
  RUG_TOP_Y,
  TABLE_TOP_Y,
  WINDOW_CENTER_X,
  WINDOW_CENTER_Y,
  WINDOW_OPENING_H,
  WINDOW_OPENING_W,
} from './model';

interface Props {
  isNight: boolean;
  lampShadeGeometry: THREE.BufferGeometry;
}

const EXTERIOR_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const EXTERIOR_FRAGMENT = `
uniform float uNight;
varying vec2 vUv;

void main() {
  // Daytime sunlit village garden sky vs cozy moonlit twilight garden.
  vec3 daySky = mix(vec3(0.99, 0.91, 0.74), vec3(0.68, 0.85, 0.93), smoothstep(0.08, 0.95, vUv.y));
  vec3 nightSky = mix(vec3(0.24, 0.28, 0.46), vec3(0.10, 0.13, 0.27), smoothstep(0.08, 0.95, vUv.y));
  vec3 color = mix(daySky, nightSky, uNight);

  // Soft sun glow (day) and crescent/halo moon (night).
  float sunGlow = exp(-6.5 * distance(vUv, vec2(0.76, 0.78)));
  color += vec3(1.0, 0.93, 0.70) * sunGlow * (1.0 - uNight) * 0.75;

  float moonDist = distance(vUv, vec2(0.74, 0.76));
  float moonDisc = 1.0 - smoothstep(0.068, 0.085, moonDist);
  float moonHalo = exp(-6.0 * moonDist);
  color += vec3(0.84, 0.90, 1.0) * (moonDisc * 0.9 + moonHalo * 0.35) * uNight;

  // Distant hillside & cozy cherry/bamboo garden silhouettes.
  float hill = 0.28 + 0.06 * sin(vUv.x * 5.2 + 0.4);
  if (vUv.y < hill) {
    vec3 dayHill = vec3(0.55, 0.67, 0.48);
    vec3 nightHill = vec3(0.15, 0.21, 0.28);
    color = mix(dayHill, nightHill, uNight);
  }

  float blossom =
    exp(-36.0 * dot(vUv - vec2(0.24, 0.44), vUv - vec2(0.24, 0.44))) +
    exp(-42.0 * dot(vUv - vec2(0.36, 0.38), vUv - vec2(0.36, 0.38))) +
    exp(-40.0 * dot(vUv - vec2(0.84, 0.40), vUv - vec2(0.84, 0.40)));
  vec3 dayBlossom = vec3(0.95, 0.76, 0.79);
  vec3 nightBlossom = vec3(0.36, 0.33, 0.49);
  color = mix(color, mix(dayBlossom, nightBlossom, uNight), clamp(blossom * 0.75, 0.0, 0.8));

  // Subtle twinkling night stars.
  float star1 = 1.0 - smoothstep(0.01, 0.022, distance(vUv, vec2(0.22, 0.80)));
  float star2 = 1.0 - smoothstep(0.008, 0.018, distance(vUv, vec2(0.46, 0.86)));
  float star3 = 1.0 - smoothstep(0.008, 0.018, distance(vUv, vec2(0.58, 0.68)));
  color += vec3(1.0, 0.96, 0.82) * (star1 + star2 + star3) * uNight * 0.75;

  gl_FragColor = vec4(color, 1.0);
}
`;

const BEAM_PATCH_FRAGMENT = `
uniform float uNight;
varying vec2 vUv;

void main() {
  // Feathered quadrilateral light patch with soft muntin pane shadows.
  vec2 edge = smoothstep(0.0, 0.16, vUv) * smoothstep(1.0, 0.84, vUv);
  float mask = edge.x * edge.y;
  float mullionX1 = smoothstep(0.012, 0.04, abs(vUv.x - 0.33));
  float mullionX2 = smoothstep(0.012, 0.04, abs(vUv.x - 0.67));
  float mullionY = smoothstep(0.016, 0.048, abs(vUv.y - 0.48));
  float fade = smoothstep(0.0, 0.85, 1.0 - vUv.y * 0.65);

  vec3 dayTint = vec3(1.0, 0.91, 0.68);
  vec3 nightTint = vec3(0.66, 0.79, 1.0);
  vec3 color = mix(dayTint, nightTint, uNight);
  float alpha = mask * mullionX1 * mullionX2 * mullionY * fade * mix(0.28, 0.18, uNight);

  gl_FragColor = vec4(color, alpha);
}
`;

const LAMP_HALO_FRAGMENT = `
uniform float uNight;
varying vec2 vUv;

void main() {
  float d = length(vUv - vec2(0.5)) * 2.0;
  float glow = pow(max(0.0, 1.0 - d), 2.3);
  vec3 color = vec3(1.0, 0.78, 0.42);
  float alpha = glow * mix(0.22, 0.38, uNight);
  gl_FragColor = vec4(color, alpha);
}
`;

const LAMP_SHADE_VERTEX = `
varying float vHeight;
void main() {
  vHeight = clamp((position.y - ${LAMP_SHADE_POS[1].toFixed(3)} + 0.14) / 0.29, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const LAMP_SHADE_FRAGMENT = `
uniform float uNight;
varying float vHeight;

void main() {
  float core = exp(-5.0 * abs(vHeight - 0.42));
  vec3 warmOuter = mix(vec3(0.96, 0.72, 0.39), vec3(1.02, 0.74, 0.36), uNight);
  vec3 warmCore = mix(vec3(1.18, 1.02, 0.74), vec3(1.42, 1.18, 0.76), uNight);
  vec3 color = mix(warmOuter, warmCore, 0.35 + 0.65 * core);
  gl_FragColor = vec4(color, 0.96);
}
`;

/**
 * Interior lighting, exterior window sky/garden shader, sunbeam/moonbeam floor patch,
 * warm amber desk lamp glow, and lightweight shadow-map refresh on player movement.
 */
export const WorkshopAtmosphere = ({ isNight, lampShadeGeometry }: Props) => {
  const quality = useGraphicsStore((state) => state.quality);
  const preset = GRAPHICS_PRESETS[quality];
  const shadowAnchor = useRef({ x: Infinity, z: Infinity, ry: 0, night: !isNight });
  const nightProgress = useRef(isNight ? 1 : 0);

  const materials = useMemo(
    () => ({
      exterior: new THREE.ShaderMaterial({
        uniforms: { uNight: { value: 0 } },
        vertexShader: EXTERIOR_VERTEX,
        fragmentShader: EXTERIOR_FRAGMENT,
        toneMapped: false,
      }),
      beamPatch: new THREE.ShaderMaterial({
        uniforms: { uNight: { value: 0 } },
        vertexShader: EXTERIOR_VERTEX,
        fragmentShader: BEAM_PATCH_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      lampHalo: new THREE.ShaderMaterial({
        uniforms: { uNight: { value: 0 } },
        vertexShader: EXTERIOR_VERTEX,
        fragmentShader: LAMP_HALO_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      lampShade: new THREE.ShaderMaterial({
        uniforms: { uNight: { value: 0 } },
        vertexShader: LAMP_SHADE_VERTEX,
        fragmentShader: LAMP_SHADE_FRAGMENT,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    }),
    [],
  );

  const matsRef = useRef(materials);

  useEffect(
    () => () => {
      for (const mat of Object.values(materials)) {
        mat.dispose();
      }
    },
    [materials],
  );

  // Sync shader night uniforms and refresh cached shadow map on movement or time change.
  useFrame((state, delta) => {
    const target = isNight ? 1 : 0;
    const step = Math.min(1, delta * 4);
    const nextNight =
      Math.abs(nightProgress.current - target) < 0.002
        ? target
        : THREE.MathUtils.lerp(nightProgress.current, target, step);
    nightProgress.current = nextNight;

    const currentMats = matsRef.current;
    currentMats.exterior.uniforms.uNight.value = nextNight;
    currentMats.beamPatch.uniforms.uNight.value = nextNight;
    currentMats.lampHalo.uniforms.uNight.value = nextNight;
    currentMats.lampShade.uniforms.uNight.value = nextNight;

    if (!preset.shadows) return;
    if (state.gl.shadowMap.autoUpdate) {
      state.gl.shadowMap.autoUpdate = false;
    }
    const p = worldFrameState.player;
    const anchor = shadowAnchor.current;
    if (
      anchor.night !== isNight ||
      Math.abs(p.x - anchor.x) > 0.02 ||
      Math.abs(p.z - anchor.z) > 0.02 ||
      Math.abs(p.ry - anchor.ry) > 0.03
    ) {
      anchor.x = p.x;
      anchor.z = p.z;
      anchor.ry = p.ry;
      anchor.night = isNight;
      state.gl.shadowMap.needsUpdate = true;
    }
  });

  return (
    <>
      {/* Warm sunlit cream-taupe space by day; cozy deep dusk-cocoa backdrop at night */}
      <color attach="background" args={[isNight ? '#2c2734' : '#c8b298']} />

      <hemisphereLight
        args={[
          isNight ? '#96a8db' : '#fff5e0',
          isNight ? '#6b4f3d' : '#b78b6d',
          isNight ? 0.84 : 1.25,
        ]}
      />

      {/* Primary directional sunlight (day) / soft moonlight (night) angled through the window */}
      <directionalLight
        key={`workshop-dir-${quality}`}
        position={isNight ? [-4.2, 7.2, -5.5] : [-4.8, 7.8, 3.6]}
        intensity={isNight ? 0.92 : 1.85}
        color={isNight ? '#afc7f7' : '#ffebc7'}
        castShadow={preset.shadows}
        shadow-mapSize={[preset.shadowMapSize, preset.shadowMapSize]}
        shadow-camera-left={-7.5}
        shadow-camera-right={7.5}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-camera-near={1}
        shadow-camera-far={24}
        shadow-bias={-0.0005}
      />

      {/* Warm local desk lamp light illuminating craft table, floorboards, and cozy workspace */}
      <pointLight
        position={[LAMP_SHADE_POS[0] + 0.08, LAMP_SHADE_POS[1] - 0.02, LAMP_SHADE_POS[2] + 0.08]}
        intensity={isNight ? 5.6 : 2.1}
        distance={11.5}
        decay={1.7}
        color="#ffbd6b"
      />

      {/* Subtle warm doorway fill so the right wall & exit charm stay inviting at night */}
      <pointLight
        position={[2.4, 2.35, -1.6]}
        intensity={isNight ? 1.85 : 0.45}
        distance={8.5}
        decay={1.9}
        color="#ffca85"
      />

      {/* Recessed outdoor garden/sky backdrop visible through the window panes */}
      <mesh
        name="작업실 창밖 풍경"
        position={[WINDOW_CENTER_X, WINDOW_CENTER_Y, BACK_WALL_Z - 0.34]}
        material={materials.exterior}
      >
        <planeGeometry args={[WINDOW_OPENING_W + 0.16, WINDOW_OPENING_H + 0.16]} />
      </mesh>

      {/* Soft sunbeam / moonbeam light patch projected onto the floorboards */}
      <mesh
        name="창문 빛자국"
        position={[WINDOW_CENTER_X + 0.85, RUG_TOP_Y + 0.004, BACK_WALL_Z + 2.35]}
        rotation={[-Math.PI / 2, 0, -0.24]}
        material={materials.beamPatch}
      >
        <planeGeometry args={[2.35, 2.85]} />
      </mesh>

      {/* Warm amber desk lamp glowing lantern shade */}
      <mesh
        name="작업실 스탠드 갓"
        geometry={lampShadeGeometry}
        material={materials.lampShade}
      />

      {/* Subtle warm glow pool on the craft table under the amber lamp */}
      <mesh
        name="스탠드 불빛"
        position={[LAMP_SHADE_POS[0] + 0.12, TABLE_TOP_Y + 0.006, LAMP_SHADE_POS[2] + 0.1]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.lampHalo}
      >
        <planeGeometry args={[1.38, 1.16]} />
      </mesh>
    </>
  );
};
