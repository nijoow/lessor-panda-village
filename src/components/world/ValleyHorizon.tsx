"use client";

import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { WORLD_SIZE } from "@/constants/world/bounds";

// The lower slopes dissolve into the same mist that hides the edge of the meadow.
export function ValleyHorizon() {
  const panorama = useTexture("/textures/sky/valley.svg");
  const material = useMemo(() => {
    const map = panorama.clone();
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.needsUpdate = true;
    return new THREE.ShaderMaterial({
      uniforms: { panorama: { value: map }, mist: { value: new THREE.Color() } },
      side: THREE.BackSide,
      transparent: true,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D panorama;
        uniform vec3 mist;
        varying vec2 vUv;
        void main() {
          vec4 paint = texture2D(panorama, vUv);
          if (paint.a < 0.02) discard;
          vec3 ridge = paint.rgb * mist;
          gl_FragColor = vec4(mix(mist, ridge, smoothstep(0.22, 0.54, vUv.y)), paint.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }, [panorama]);
  useEffect(() => () => {
    material.uniforms.panorama.value.dispose();
    material.dispose();
  }, [material]);
  useFrame(({ scene }) => {
    if (scene.fog) material.uniforms.mist.value.copy(scene.fog.color);
  });
  return (
    <mesh position={[WORLD_SIZE.centerX, 18, WORLD_SIZE.centerZ]} material={material} renderOrder={-10}>
      <cylinderGeometry args={[205, 205, 104, 80, 1, true]} />
    </mesh>
  );
}
