"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls,
  PerspectiveCamera,
  Sky,
  Stars,
  Preload,
  AdaptiveEvents,
  Environment as EnvironmentMap,
  Lightformer,
} from "@react-three/drei";
import { EffectComposer, Bloom, SMAA } from "@react-three/postprocessing";
import { ReactNode, useMemo, useRef, Suspense, useLayoutEffect, useState } from "react";
import * as THREE from "three";
import { PhotoCamera } from "./world/PhotoCamera";
import { ValleyHorizon } from "./world/ValleyHorizon";
import { frameLerp } from "@/utils/math";
import { worldFrameState } from "@/runtime/worldFrameState";
import { useWorldShadowSignals } from "@/hooks/useWorldShadowSignals";
import type { PlaceId } from "@/constants/world/places";
import { WORKSHOP_ROOM } from "@/constants/world/workshop";
import { ARRIVAL_VIEWS } from "@/constants/world/riverWalk";
import { WORLD_FOG, GRAPHICS_PRESETS } from "@/constants/rendering";

import { OrbitControls as OrbitImpl, type Sky as SkyImpl } from "three-stdlib";
import { useGraphicsStore } from "@/stores/graphicsStore";
import { useGraphicsMonitor } from "@/hooks/useGraphicsMonitor";

// ──────────────────────────────────────────────────
// 낮/밤 사이클 (태양 진행도 하나로 조명 + 하늘을 함께 갱신)
// ──────────────────────────────────────────────────
// 그림자맵 갱신 임계값. 이보다 작은 변화는 2048 그림자맵에서 한 텍셀도
// 움직이지 않으므로 다시 그릴 이유가 없다.
const SHADOW_MOVE_EPS = 0.02; // 월드 유닛 / 라디안
const SHADOW_SUN_EPS = 0.0005; // 태양 진행도(0~1)
const MEDIUM_SHADOW_FPS = 30;

export const DayNightCycle = ({ isNight }: { isNight: boolean }) => {
  const quality = useGraphicsStore((state) => state.quality);
  const preset = GRAPHICS_PRESETS[quality];
  const dirLightRef = useRef<THREE.DirectionalLight>(null!);
  const ambLightRef = useRef<THREE.AmbientLight>(null!);
  const skyRef = useRef<SkyImpl | null>(null);
  // Drei creates a new Sky primitive for each village visit. R3F leaves
  // primitive disposal to its owner, including the sky box and shader.
  useLayoutEffect(() => {
    const sky = skyRef.current;
    return () => {
      sky?.geometry.dispose();
      sky?.material.dispose();
    };
  }, []);
  const fogRef = useRef<THREE.Fog>(null!);
  const sunProgress = useRef(isNight ? 0 : 1);
  // 그림자 카메라(±30)가 플레이어를 따라다니도록 라이트 타깃을 이동
  const lightTarget = useMemo(() => new THREE.Object3D(), []);

  // 그림자맵을 마지막으로 그렸을 때의 캐스터 상태
  const shadowAnchor = useRef({
    tick: -1,
    animating: false,
    x: Infinity,
    z: 0,
    ry: 0,
    sun: -1,
    revision: -1,
    y: -1,
  });

  useFrame((state, delta) => {
    // 플레이어·주민·해가 움직인 프레임에만 캐시된 그림자맵을 갱신한다.
    if (state.gl.shadowMap.autoUpdate) {
      state.gl.shadowMap.autoUpdate = false;
    }

    // isNight 상태에 따라 sunProgress (0: 밤, 1: 낮)를 부드럽게 보간
    const targetProgress = isNight ? 0 : 1;
    sunProgress.current = THREE.MathUtils.lerp(
      sunProgress.current,
      targetProgress,
      frameLerp(0.015, Math.min(delta, 0.1)),
    );

    // angle 계산 (낮=PI/2, 밤=-PI/2)
    const angle = (sunProgress.current - 0.5) * Math.PI;
    const sunY = Math.sin(angle);
    const sunX = Math.cos(angle);
    const dayIntensity = Math.max(0, sunY);

    if (dirLightRef.current) {
      const p = worldFrameState.player;
      dirLightRef.current.position.set(
        p.x + sunX * 30 - dayIntensity * 17,
        Math.max(sunY * 30, 8),
        p.z + 15,
      );
      if (dirLightRef.current.target !== lightTarget) {
        dirLightRef.current.target = lightTarget;
      }
      lightTarget.position.set(p.x, 0, p.z);
      lightTarget.updateMatrixWorld();

      // 낮에는 강한 빛, 밤에는 은은한 푸른빛
      dirLightRef.current.intensity =
        dayIntensity * 1.8 + (1 - dayIntensity) * 0.5;

      dirLightRef.current.color.setRGB(
        0.60 + dayIntensity * 0.40,
        0.70 + dayIntensity * 0.23,
        1.00 - dayIntensity * 0.19,
      );
    }

    if (ambLightRef.current) {
      // 환경맵이 간접광을 담당하므로 앰비언트는 낮춰 잡는다
      ambLightRef.current.intensity =
        dayIntensity * 0.48 + (1 - dayIntensity) * 0.25;
      ambLightRef.current.color.setRGB(
        0.8 + dayIntensity * 0.2,
        0.85 + dayIntensity * 0.15,
        1.0,
      );
    }

    // 안개도 하늘과 같은 진행도로 함께 물든다
    if (fogRef.current) {
      fogRef.current.color.setRGB(
        0.06 + dayIntensity * 0.68,
        0.08 + dayIntensity * 0.72,
        0.16 + dayIntensity * 0.59,
      );
      fogRef.current.near = THREE.MathUtils.lerp(
        WORLD_FOG.night.near,
        WORLD_FOG.day.near,
        dayIntensity,
      );
      fogRef.current.far = THREE.MathUtils.lerp(
        WORLD_FOG.night.far,
        WORLD_FOG.day.far,
        dayIntensity,
      );
    }

    skyRef.current?.material.uniforms.sunPosition.value.set(
      sunX * 20 - dayIntensity * 11,
      sunY * 20,
      15,
    );

    if (!preset.shadows) return;
    const anchor = shadowAnchor.current;
    const elapsed = state.clock.elapsedTime;
    // Only consume a dirty pose/revision when its map can actually be drawn.
    // Fixed time slots preserve the average rate on 60, 75 and 144 Hz displays.
    const tick = Math.floor(elapsed * MEDIUM_SHADOW_FPS + 1e-8);
    if (quality === "medium" && tick === anchor.tick) return;

    const playerPos = worldFrameState.player;
    const runtime = worldFrameState.shadows;
    const animating = playerPos.emoting || elapsed < runtime.animationUntil;
    if (
      animating || anchor.animating ||
      Math.abs(playerPos.y - anchor.y) > 0.005 ||
      runtime.revision !== anchor.revision ||
      Math.abs(playerPos.x - anchor.x) > SHADOW_MOVE_EPS ||
      Math.abs(playerPos.z - anchor.z) > SHADOW_MOVE_EPS ||
      Math.abs(playerPos.ry - anchor.ry) > SHADOW_MOVE_EPS ||
      Math.abs(sunProgress.current - anchor.sun) > SHADOW_SUN_EPS
    ) {
      anchor.tick = tick;
      anchor.animating = animating;
      anchor.y = playerPos.y;
      anchor.revision = runtime.revision;
      anchor.x = playerPos.x;
      anchor.z = playerPos.z;
      anchor.ry = playerPos.ry;
      anchor.sun = sunProgress.current;
      state.gl.shadowMap.needsUpdate = true;
    }
  });

  return (
    <>
      <fog
        ref={fogRef}
        attach="fog"
        args={["#c7dcea", WORLD_FOG.day.near, WORLD_FOG.day.far]}
      />
      <ambientLight ref={ambLightRef} intensity={1.0} />
      <primitive object={lightTarget} />
      <directionalLight
        key={quality}
        ref={dirLightRef}
        position={[10, 20, 10]}
        intensity={2.5}
        castShadow={preset.shadows}
        shadow-mapSize={[preset.shadowMapSize, preset.shadowMapSize]}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-bias={-0.0004}
      />
      <Sky
        ref={skyRef}
        distance={450}
        sunPosition={[10, 5, 8]}
        inclination={0.52}
        azimuth={0.25}
        turbidity={6}
        rayleigh={0.5}
      />
    </>
  );
};

// ──────────────────────────────────────────────────
// 절차적 환경맵
//
// 표준 재질(PBR)은 환경맵이 없으면 간접광과 반사가 전혀 없어 조명을 올려도
// 플라스틱처럼 보인다. drei의 preset은 CDN에서 HDR을 받아오므로, 외부 의존
// 없이 하늘·지면·해를 직접 그려 작은 큐브맵으로 굽는다.
//
// frames={1}이라 한 번만 굽는다. 낮밤이 바뀌면 children이 바뀌므로 drei가
// 같은 큐브 타깃에 다시 구워 준다(three가 pmremVersion으로 갱신을 감지한다).
// key로 리마운트하면 60초마다 큐브 렌더 타깃을 새로 할당·해제하게 된다.
// ──────────────────────────────────────────────────
export const StylizedEnvironment = ({ isNight }: { isNight: boolean }) => (
  <EnvironmentMap resolution={64} frames={1}>
    {/* 하늘 */}
    <mesh scale={100}>
      <sphereGeometry args={[1, 24, 16]} />
      <meshBasicMaterial
        color={isNight ? "#1b2442" : "#a8cbe6"}
        side={THREE.BackSide}
      />
    </mesh>
    {/* 지면 반사광 — 아래에서 올라오는 잔디 톤 */}
    <mesh scale={100} rotation={[-Math.PI / 2, 0, 0]} position={[0, -30, 0]}>
      <circleGeometry args={[1, 24]} />
      <meshBasicMaterial color={isNight ? "#151d2e" : "#7f9e63"} />
    </mesh>
    {/* 해 / 달 */}
    <Lightformer
      form="circle"
      intensity={isNight ? 0.6 : 1.7}
      color={isNight ? "#9fb6ff" : "#fff4e0"}
      position={[10, 12, 8]}
      scale={12}
    />
    {/* 반대편 채움광 */}
    <Lightformer
      form="rect"
      intensity={isNight ? 0.25 : 0.7}
      color={isNight ? "#6b7bb0" : "#cfe4f5"}
      position={[-14, 8, -10]}
      scale={[20, 14, 1]}
    />
  </EnvironmentMap>
);

// ──────────────────────────────────────────────────
// 메인 Scene 컴포넌트
// ──────────────────────────────────────────────────
interface SceneProps {
  place?: PlaceId;
  children: ReactNode;
  isNight: boolean;
  contextLost: boolean;
  onContextLostChange: (lost: boolean) => void;
  onCanvasReady?: () => void;
}

function contextAvailable(gl: THREE.WebGLRenderer) {
  const context = gl.getContext();
  return !context.isContextLost() && context.getContextAttributes() !== null;
}

function GraphicsRuntime({ isNight, contextLost, onContextLostChange }: Omit<SceneProps, "children">) {
  useGraphicsMonitor();
  useWorldShadowSignals();
  const getThree = useThree(state => state.get);
  const pausedAt = useRef<number | null>(null);
  const quality = useGraphicsStore(state => state.quality);
  const preset = GRAPHICS_PRESETS[quality];
  const [generation, setGeneration] = useState(0);

  useLayoutEffect(() => {
    const { gl, clock } = getThree();
    const canvas = gl.domElement;
    const lost = (event: Event) => {
      event.preventDefault();
      pausedAt.current ??= clock.elapsedTime;
      onContextLostChange(true);
    };
    const restored = () => {
      if (!contextAvailable(gl)) return;
      setGeneration(n => n + 1);
      onContextLostChange(false);
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    onContextLostChange(!contextAvailable(gl));
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
    };
  }, [getThree, onContextLostChange]);

  // A quality change can render before the browser dispatches its loss event.
  // The composer reads context attributes synchronously in its constructor.
  const ready = !contextLost && contextAvailable(getThree().gl);
  useLayoutEffect(() => {
    if (!ready) return;
    const { gl, clock } = getThree();
    // R3F resets elapsedTime on frameloop changes. Keep resident timers and
    // greetings on the same timeline when the existing world resumes.
    if (pausedAt.current !== null) {
      clock.elapsedTime = Math.max(clock.elapsedTime, pausedAt.current);
      pausedAt.current = null;
    }
    gl.shadowMap.enabled = preset.shadows;
    gl.shadowMap.needsUpdate = preset.shadows;
    if (!preset.bloom) gl.autoClear = true;
  }, [getThree, ready, preset, generation]);
  if (!ready) return null;
  return (
    <>
      <StylizedEnvironment key={generation} isNight={isNight} />
      {preset.bloom && (
        <EffectComposer key={`${quality}-${generation}`} multisampling={preset.multisampling}>
          <Bloom
            luminanceThreshold={isNight ? 0.9 : 1.15}
            mipmapBlur
            intensity={isNight ? 0.45 : 0.15}
            radius={0.4}
          />
          <SMAA />
        </EffectComposer>
      )}
    </>
  );
}

function ArrivalCamera() {
  const get = useThree(state => state.get);
  // Keep the chosen opening pose when the keyboard opens or the visitor orbits.
  const [view] = useState(() => {
    const { width, height } = get().size;
    return width < height ? ARRIVAL_VIEWS.portrait : ARRIVAL_VIEWS.landscape;
  });
  return <PerspectiveCamera makeDefault position={view.position} fov={view.fov} />;
}

function WorkshopCamera() {
  const controls = useThree(s => s.controls);
  const camera = useThree(s => s.camera);
  const aspect = useThree(s => s.size.width / s.size.height);
  useLayoutEffect(() => {
    if (!(controls instanceof OrbitImpl) || !(camera instanceof THREE.PerspectiveCamera)) return;
    const savedOffset = camera.position.clone().sub(controls.target);
    const nearEdge = WORKSHOP_ROOM.depth / 2;
    // The portrait view fits the floor and its projecting wooden trim.
    const halfWidth = WORKSHOP_ROOM.width / 2 + (aspect < 1 ? 0.12 : 0.6);
    const distance = Math.max(13, nearEdge + halfWidth / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect));
    controls.target.set(0, 0.75, 0);
    camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(0, 0.66, 0.75).normalize(), distance);
    controls.update();
    return () => {
      camera.position.copy(controls.target).add(savedOffset);
      controls.update();
    };
  }, [aspect, camera, controls]);
  return null;
}

export const Scene = ({ children, place = "village", isNight, contextLost, onContextLostChange, onCanvasReady }: SceneProps) => {
  const quality = useGraphicsStore((state) => state.quality);
  const dpr = useGraphicsStore((state) => state.dpr);
  const preset = GRAPHICS_PRESETS[quality];
  return (
    <Canvas
      onCreated={onCanvasReady}
      frameloop={contextLost ? "never" : "always"}
      shadows={preset.shadows ? { type: THREE.PCFShadowMap } : false}
      fallback={<p>레파와 레미가 사는 마을의 3D 산책 화면</p>}
      onContextMenu={(e) => e.preventDefault()}
      dpr={dpr}
      gl={{
        powerPreference: "high-performance",
        antialias: false, // 성능 최적화
        stencil: false,
        depth: true,
      }}
    >
      <GraphicsRuntime isNight={isNight} contextLost={contextLost} onContextLostChange={onContextLostChange} />
      <ArrivalCamera />
      <OrbitControls
        makeDefault
        enablePan={false}
        enableRotate={place !== "workshop"}
        minDistance={6}
        maxDistance={40}
        minPolarAngle={Math.PI / 6}
        maxPolarAngle={Math.PI * 0.445}
      />

      {place === "workshop" && <WorkshopCamera />}
      {place === "village" && <>
        <PhotoCamera />
        <DayNightCycle isNight={isNight} />
        <Suspense fallback={null}><ValleyHorizon /></Suspense>
        {/* count를 바꾸면 geometry가 재생성되므로 visible 토글로 처리 */}
        <group visible={isNight}>
          <Stars
            radius={370}
            depth={48}
            count={preset.stars}
            factor={9}
            fade
            speed={0.5}
          />
        </group>
      </>}

      <Suspense fallback={null}>{children}</Suspense>


      <Preload all />
      <AdaptiveEvents />
    </Canvas>
  );
};
