"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, Shape, type Group } from "three";
import { WIND_CHIME } from "@/constants/world/village";
import { hangingLeaves, LEAVES, type Leaf } from "@/domain/windChime";
import { useWindChimeStore } from "@/stores/windChimeStore";

function leafShape(id: Leaf) {
  const s = new Shape();
  s.moveTo(0, 0);
  if (id === "maple") {
    for (const [x, y] of [[-.16,-.08],[-.09,-.15],[-.21,-.23],[-.07,-.21],[0,-.36],[.07,-.21],[.21,-.23],[.09,-.15],[.16,-.08]]) s.lineTo(x,y);
  } else if (id === "ginkgo") {
    s.lineTo(-.21, -.21);
    s.quadraticCurveTo(-.12, -.35, 0, -.25);
    s.quadraticCurveTo(.12, -.35, .21, -.21);
  } else if (id === "cherry") {
    s.bezierCurveTo(-.19,-.13,-.13,-.32,-.035,-.31);
    s.lineTo(0,-.26);
    s.bezierCurveTo(.18,-.42,.15,-.11,0,0);
  } else {
    s.bezierCurveTo(-.12,-.15,-.06,-.27,.05,-.40);
    s.quadraticCurveTo(.12,-.12,0,0);
  }
  s.closePath();
  return s;
}

const shapes = {
  bamboo: leafShape("bamboo"), cherry: leafShape("cherry"),
  maple: leafShape("maple"), ginkgo: leafShape("ginkgo"),
};

export function WindChime() {
  const recent = useWindChimeStore(s => s.recent);
  const swing = useRef<Group>(null);
  const previous = useRef(useWindChimeStore.getState().strikes);
  const amplitude = useRef(0);
  useFrame(({ clock }, dt) => {
    const strikes = useWindChimeStore.getState().strikes;
    if (strikes !== previous.current) amplitude.current = .28;
    previous.current = strikes;
    amplitude.current *= Math.exp(-dt * 2);
    if (swing.current) swing.current.rotation.z =
      Math.sin(clock.elapsedTime * 1.8) * .035 + Math.sin(clock.elapsedTime * 10) * amplitude.current;
  });
  return <group position={[WIND_CHIME.x, WIND_CHIME.y, WIND_CHIME.z]} ref={swing}>
    <mesh position-y={-.24}>
      <cylinderGeometry args={[.018,.018,.48,6]} /><meshStandardMaterial color="#765039" />
    </mesh>
    <mesh position-y={-.58}>
      <cylinderGeometry args={[.12,.38,.28,20]} /><meshStandardMaterial color="#b88c51" metalness={.45} roughness={.37} />
    </mesh>
    {hangingLeaves(recent).map((leaf, i, leaves) => {
      const x = (i - (leaves.length - 1) / 2) * .15;
      const length = .32 + (i % 3) * .12;
      return <group key={i} position={[x,-.72,.05 + (i % 2) * .09]}>
        <mesh position-y={-length / 2}>
          <cylinderGeometry args={[.033,.033,length,8]} /><meshStandardMaterial color="#e7c98a" metalness={.55} roughness={.4} />
        </mesh>
        <mesh position-y={-length} rotation-z={x * 1.4}>
          <shapeGeometry args={[shapes[leaf]]} />
          <meshStandardMaterial color={LEAVES[leaf].color} side={DoubleSide} />
        </mesh>
      </group>;
    })}
  </group>;
}
