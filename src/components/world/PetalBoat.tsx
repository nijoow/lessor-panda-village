"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Float32BufferAttribute, Mesh, Vector3 } from "three";
import { ROUTINE_SECONDS } from "@/constants/world/residents";
import { RIVER_SURFACE_Y, riverSections } from "@/constants/world/riverbanks";
import { RIVERSIDE } from "@/constants/world/riverside";
import { villageNow } from "@/runtime/villageClock";

function makePetalBoat() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  // A curled leaf carries a single fallen petal. Both surfaces share one draw.
  function blade(length: number, width: number, rise: number, angle: number, y: number, tint: string) {
    const start = positions.length / 3;
    const color = new Color(tint);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const envelope = Math.sin(Math.PI * t) * (0.8 + 0.38 * t);
      for (const side of [-1, 0, 1]) {
        const x = side * width * envelope, z = (t - 0.5) * length;
        positions.push(x * Math.cos(angle) + z * Math.sin(angle),
          y + rise * (Math.abs(side) * envelope + 0.55 * (2 * t - 1) ** 2),
          z * Math.cos(angle) - x * Math.sin(angle));
        const shade = side === 0 ? 1.12 : side < 0 ? 0.85 : 1;
        colors.push(color.r * shade, color.g * shade, color.b * shade);
      }
      if (!i) continue;
      const a = start + (i - 1) * 3;
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4,
        a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
  }
  blade(0.82, 0.22, 0.085, 0, 0, "#a2ad62");
  blade(0.40, 0.16, 0.11, 0.52, 0.048, "#f3adc0");
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function PetalBoat() {
  const mesh = useRef<Mesh>(null!);
  const geometry = useMemo(() => makePetalBoat(), []);
  const course = useMemo(() => {
    const river = RIVERSIDE.rivers?.[0], crossing = RIVERSIDE.bridges?.[0];
    if (!river || !crossing) return null;
    const points = riverSections(river)
      .filter(p => p.z >= crossing.z - 7 && p.z <= crossing.z + 13)
      .map(p => new Vector3(p.x - p.nx * p.half * 0.66, RIVER_SURFACE_Y + 0.022, p.z - p.nz * p.half * 0.66));
    return new CatmullRomCurve3(points);
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    if (!course) return;
    const seconds = (villageNow() / 1000) % ROUTINE_SECONDS;
    const progress = (seconds - 42) / 34;
    mesh.current.visible = progress > 0 && progress < 1;
    if (!mesh.current.visible) return;
    course.getPoint(progress, mesh.current.position);
    mesh.current.rotation.set(0.05 * Math.sin(seconds * 1.7), 0.65 * Math.sin(seconds * 0.32), 0.07 * Math.cos(seconds));
    mesh.current.scale.setScalar(Math.min(1, progress * 12, (1 - progress) * 12));
  });
  return <mesh ref={mesh} name="꽃잎 배" geometry={geometry} visible={false} renderOrder={3}>
    <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.78} />
  </mesh>;
}
