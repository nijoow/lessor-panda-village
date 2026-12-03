"use client";

import { useEffect, useMemo, useRef } from "react";
import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CLOUD_BANKS } from "@/constants/world/clouds";
import { WORLD_FOG } from "@/constants/rendering";

function buildCloudGeometry() {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0,
  ], 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  const centers = [];
  const styles = [];
  for (const [x, y, z, width, bank, phase, mirror] of CLOUD_BANKS) {
    centers.push(x, y, z, width);
    styles.push(bank, phase, mirror);
  }
  geometry.setAttribute("bankCenter", new THREE.InstancedBufferAttribute(new Float32Array(centers), 4));
  geometry.setAttribute("bankStyle", new THREE.InstancedBufferAttribute(new Float32Array(styles), 3));
  geometry.instanceCount = CLOUD_BANKS.length;
  return geometry;
}

export function CloudBanks() {
  const atlas = useTexture("/textures/sky/cloud-banks.webp");
  const geometry = useMemo(() => buildCloudGeometry(), []);
  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      atlas: { value: atlas },
      time: { value: 0 },
      daylight: { value: 1 },
      fogDistance: { value: new THREE.Vector2(WORLD_FOG.day.near, WORLD_FOG.day.far) },
      mist: { value: new THREE.Color("#c7dcea") },
    },
    vertexShader: `
      attribute vec4 bankCenter;
      attribute vec3 bankStyle;
      uniform float time;
      varying vec2 atlasUv;
      varying float underside;
      varying float depth;
      varying float opacity;
      void main() {
        vec3 center = bankCenter.xyz;
        float breeze = .010 + .004 * sin(bankStyle.y);
        center.x += 2.3 * sin(time * breeze + bankStyle.y);
        center.z += .7 * sin(time * breeze + bankStyle.y + 1.1);
        vec3 offset = center - cameraPosition;
        float distanceToBank = length(offset);
        vec3 towardBank = offset / max(distanceToBank, .001);
        // Let the overhead map-like view and cameras passing through a bank see the player.
        opacity = smoothstep(.28, 1.3, distanceToBank / bankCenter.w)
          * smoothstep(-.45, .03, towardBank.y);
        underside = smoothstep(.04, .90, towardBank.y);
        vec4 viewCenter = modelViewMatrix * vec4(center, 1.);
        depth = -viewCenter.z;
        viewCenter.xy += position.xy * vec2(1., .5625) * bankCenter.w;
        atlasUv = vec2((mix(uv.x, 1. - uv.x, bankStyle.z) + bankStyle.x) / 3., uv.y * .5);
        gl_Position = projectionMatrix * viewCenter;
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform float daylight;
      uniform vec3 mist;
      uniform vec2 fogDistance;
      varying vec2 atlasUv;
      varying float underside;
      varying float depth;
      varying float opacity;
      void main() {
        // Blend premultiplied light so thin vapor stays bright between the two baked views.
        vec4 horizon = texture2D(atlas, atlasUv + vec2(0., .5));
        vec4 below = texture2D(atlas, atlasUv);
        float alpha = mix(horizon.a, below.a, underside);
        if (alpha * opacity < .012) discard;
        float light = mix(horizon.r * horizon.a, below.r * below.a, underside) / alpha;
        vec3 shade = mix(vec3(.050,.070,.119), vec3(.47,.57,.66), daylight);
        vec3 rim = mix(vec3(.27,.33,.47), vec3(1.36,1.27,1.11), daylight);
        vec3 color = mix(shade, rim, smoothstep(.03,.93,light));
        float haze = smoothstep(fogDistance.x, fogDistance.y, depth);
        gl_FragColor = vec4(mix(color, mist, .52 * haze), alpha * opacity * (1. - .45 * haze));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), [atlas]);

  const cloudMesh = useRef<THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>>(null);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ scene, clock }) => {
    const uniforms = cloudMesh.current?.material.uniforms;
    if (!uniforms) return;
    uniforms.time.value = clock.elapsedTime;
    if (scene.fog instanceof THREE.Fog) {
      uniforms.mist.value.copy(scene.fog.color);
      uniforms.fogDistance.value.set(scene.fog.near, scene.fog.far);
      uniforms.daylight.value = THREE.MathUtils.inverseLerp(
        WORLD_FOG.night.near, WORLD_FOG.day.near, scene.fog.near,
      );
    }
  });
  return <mesh ref={cloudMesh} name="village-cloud-banks" geometry={geometry} material={material}
    frustumCulled={false} renderOrder={-9} />;
}
