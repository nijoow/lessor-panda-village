"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "three-stdlib";
import * as THREE from "three";
import {
  MARSH_LAMPS,
  REED_BEDS,
  FERRY_MOORINGS,
  MARSH_CAMERA_OFFSET,
  MARSH_ISLETS,
} from "@/constants/world/marsh";
import { useGroundTap } from "@/hooks/useGroundTap";
import { buildBankLantern, buildWalkway } from "./marsh/walkwayGeometry";
import { buildIslet, buildWillow, buildReeds, buildLilyRaft } from "./marsh/wetlandGeometry";
import { MarshWater } from "./marsh/MarshWater";
import { FerryBoat } from "./FerryBoat";
import { CulledInstances } from "./environment/CulledInstances";
import { staticInstance } from "./environment/instanceData";

const waterY = FERRY_MOORINGS.marsh.waterY;
const lamps = MARSH_LAMPS.map(([x, z]) => staticInstance({ position: [x, 0, z] }));
const reflections = MARSH_LAMPS.map(([x, z]) => staticInstance({ position: [x, waterY + 0.009, z] }));
const reeds = REED_BEDS.flatMap(([x, z], i) =>
  [0, 1].map((j) =>
    staticInstance({
      position: [x + j * 0.73, waterY, z + j * 0.68],
      rotation: [0, i * 2.4 + j, 0],
      scale: j ? 0.85 : 1.17,
    }),
  ),
);
const lilies = REED_BEDS.map(([x, z], i) =>
  staticInstance({
    position: [x - 0.91, waterY + 0.022, z - 1.09],
    rotation: [0, i * 2.4, 0],
    scale: 1.12,
  }),
);
const islands = MARSH_ISLETS.map(({ x, z, width, depth }) =>
  staticInstance({
    position: [x, waterY, z],
    scale: [width, 1, depth],
  }),
);
const willows = MARSH_ISLETS.flatMap(({ x, z, width, depth }, i) => [
  staticInstance({
    position: [x + width * 0.1, waterY + 0.66, z],
    rotation: [0, i * 2.4, 0],
    scale: 1.05 + 0.26 * (i % 3),
  }),
  staticInstance({
    position: [x - width * 0.28, waterY + 0.47, z - depth * 0.05],
    rotation: [0, i, 0],
    scale: [0.73, 0.49, 0.71],
  }),
]);

function MarshView() {
  const controls = useThree((s) => s.controls);
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    if (!(controls instanceof OrbitControls)) return;
    const saved = camera.position.clone().sub(controls.target);
    camera.position.copy(controls.target).add(new THREE.Vector3(...MARSH_CAMERA_OFFSET));
    controls.update();
    return () => {
      camera.position.copy(controls.target).add(saved);
      controls.update();
    };
  }, [camera, controls]);
  return (
    <mesh scale={130}>
      <sphereGeometry args={[1, 32, 20]} />
      <shaderMaterial
        side={THREE.BackSide}
        depthWrite={false}
        vertexShader={`
        varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`}
        fragmentShader={`
        varying vec3 direction;
        void main() {
          vec3 d = normalize(direction);
          vec3 sky = mix(vec3(.58,.44,.45), vec3(.19,.21,.38), smoothstep(-.03,.4,d.y));
          float moon = distance(d, normalize(vec3(.36,.14,-.93)));
          sky += vec3(.8,.61,.37) * (1.-smoothstep(.027,.03,moon));
          gl_FragColor = vec4(sky, 1.);
        }`}
      />
    </mesh>
  );
}

function Fireflies() {
  const positions = useMemo(
    () =>
      new Float32Array(
        REED_BEDS.flatMap(([x, z], bed) =>
          Array.from({ length: 7 }, (_, i) => [
            x + 2 * Math.sin(i * 12 + bed),
            0.8 + 0.53 * Math.cos(i + bed),
            z + 2 * Math.cos(i * 7 + bed),
          ]).flat(),
        ),
      ),
    [],
  );
  const uniforms = useMemo(() => ({ time: { value: 0 }, pixels: { value: 1 } }), []);
  const material = useRef<THREE.ShaderMaterial>(null!);
  useFrame(({ clock, gl, size }) => {
    material.current.uniforms.time.value = clock.elapsedTime;
    material.current.uniforms.pixels.value = size.height * gl.getPixelRatio();
  });
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={`
        uniform float time, pixels;
        varying float glow;
        void main() {
          float phase = position.x * 5.3 + position.z * 3.1;
          float seed = fract(sin(phase) * 1937.21);
          float t = time * (0.52 + 0.38 * seed) + phase;
          vec3 p = position + vec3(0.48*sin(t), 0.25*cos(t*1.32), 0.36*sin(t*0.82));
          vec4 eye = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * eye;
          gl_PointSize = clamp(pixels * (0.15 + 0.16 * seed) / max(1., -eye.z), 2., 17.);
          glow = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(t), 2.);
        }`}
        fragmentShader={`
        varying float glow;
        void main() {
          float d = length(gl_PointCoord - vec2(.5)) * 2.;
          float halo = pow(max(0., 1.-d), 2.);
          gl_FragColor = vec4(1., 0.94, 0.42, glow * (halo + 0.35 * (1.-smoothstep(0.04,0.23,d))));
        }`}
      />
    </points>
  );
}

export default function FireflyMarsh({ inputLocked }: { inputLocked: boolean }) {
  const tap = useGroundTap(inputLocked);
  const resources = useMemo(
    () => ({
      deck: buildWalkway(),
      lamp: buildBankLantern(),
      islet: buildIslet(),
      willow: buildWillow(),
      reeds: buildReeds(),
      lily: buildLilyRaft(),
      paper: new THREE.BoxGeometry(0.394, 0.48, 0.394).translate(0, 1.2, 0),
      matte: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
      glow: new THREE.ShaderMaterial({
        vertexShader: `varying vec3 p;
        void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec3 p;
        void main(){
          float wick=exp(-18.*length(vec2(min(abs(p.x),abs(p.z)),(p.y-1.16)*0.65)));
          float light=0.55*exp(-6.*abs(p.y-1.16))+0.45*wick;
          gl_FragColor=vec4(mix(vec3(1.,0.60,0.27),vec3(1.,0.96,0.75),light),1.);
        }`,
      }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const resource of Object.values(resources)) resource.dispose();
    },
    [resources],
  );
  return (
    <>
      <MarshView />
      <color attach="background" args={["#857991"]} />
      <fog attach="fog" args={["#a48794", 24, 62]} />
      <hemisphereLight args={["#ddd4eb", "#647d84", 1.18]} />
      <directionalLight position={[-16, 9, -12]} color="#ffbb8e" intensity={1.8} />
      <MarshWater waterY={waterY} reflections={reflections} />
      <group {...tap}>
        <mesh name="습지 산책로" geometry={resources.deck} material={resources.matte} />
      </group>
      <CulledInstances
        name="등불 기둥"
        geometry={resources.lamp}
        material={resources.matte}
        records={lamps}
      />
      <CulledInstances name="등불" geometry={resources.paper} material={resources.glow} records={lamps} />
      <CulledInstances
        name="갈대밭"
        geometry={resources.reeds}
        material={resources.matte}
        records={reeds}
      />
      <CulledInstances
        name="수련"
        geometry={resources.lily}
        material={resources.matte}
        records={lilies}
      />
      <CulledInstances
        name="이끼 섬"
        geometry={resources.islet}
        material={resources.matte}
        records={islands}
      />
      <CulledInstances
        name="물버들"
        geometry={resources.willow}
        material={resources.matte}
        records={willows}
      />
      <Fireflies />
      <FerryBoat place="marsh" />
    </>
  );
}
