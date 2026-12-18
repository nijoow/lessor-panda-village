"use client";

import { useMemo, useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";
import { CulledInstances } from "../environment/CulledInstances";
import type { StaticInstanceRecord } from "../environment/instanceData";

export function MarshWater({
  waterY,
  reflections,
}: {
  waterY: number;
  reflections: StaticInstanceRecord[];
}) {
  const time = useMemo(() => ({ value: 0 }), []);
  const waveClock = useRef<T.IUniform<number>>(null!);
  const water = useRef<T.ShaderMaterial>(null!);
  const patches = useMemo(() => {
    const geometry = new T.PlaneGeometry(3, 3).rotateX(-Math.PI / 2);
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time },
      vertexShader: `varying vec2 p; varying float phase;
        void main(){ p=position.xz; phase=instanceMatrix[3].x;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float time; varying vec2 p; varying float phase;
        void main(){
          float d=length(p*vec2(1.12,0.92));
          float ring=pow(.5+.5*cos(31.*d-time*1.4+phase),8.);
          float spread=exp(-3.9*d*d)*(1.-smoothstep(0.08,1.48,d));
          float broken=.54+.46*sin(3.5*p.x+1.6*p.y+phase);
          float alpha=spread*(.20+.44*ring*broken);
          gl_FragColor=vec4(1.,.73,.42,alpha);
        }`,
    });
    return { geometry, material };
  }, [time]);
  useEffect(() => {
    waveClock.current = patches.material.uniforms.time;
  }, [patches]);
  useFrame(({ clock }) => {
    water.current.uniforms.time.value = clock.elapsedTime;
    if (waveClock.current) waveClock.current.value = clock.elapsedTime;
  });
  useEffect(
    () => () => {
      patches.geometry.dispose();
      patches.material.dispose();
    },
    [patches],
  );
  return (
    <>
      <mesh position-y={waterY} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[190, 190]} />
        <shaderMaterial
          ref={water}
          uniforms={{ time }}
          vertexShader={`
        varying vec2 p; varying float depth;
        void main(){ vec4 world=modelMatrix*vec4(position,1.); p=world.xz;
          vec4 eye=viewMatrix*world; depth=-eye.z; gl_Position=projectionMatrix*eye; }`}
          fragmentShader={`uniform float time; varying vec2 p; varying float depth;
          void main(){
            float bands=sin(1.15*p.y+.72*p.x+1.4*sin(0.65*p.x)+.3*time);
            float fleck=sin(7.8*p.y+1.8*sin(1.4*p.x+0.22*time)+.53*time);
            vec3 water=mix(vec3(.16,.27,.32),vec3(.205,.314,.36),.5+.5*bands);
            float ripples=.5+.5*sin(2.7*p.x-1.2*p.y+sin(1.7*p.x+.3*time));
            water+=vec3(.04,.044,.043)*smoothstep(.51,.90,ripples)*smoothstep(.84,.99,fleck)*smoothstep(.37,.94,bands);
            gl_FragColor=vec4(mix(water,vec3(.58,.44,.45),smoothstep(19.,65.,depth)),1.);
          }`}
        />
      </mesh>
      <CulledInstances name="등불 잔물결" {...patches} records={reflections} />
    </>
  );
}
