"use client";

import { useMemo, type Ref } from "react";
import type { BufferGeometry, Mesh, Object3D } from "three";
import type { VisitorDetail } from "@/lib/player/remoteVisitorLod";
import { buildVisitorSatchelGeometry } from "./visitorSatchelGeometry";

const geometry = buildVisitorSatchelGeometry();
let mediumGeometry: BufferGeometry | undefined;

export function setVisitorSatchelDetail(mesh: Mesh, detail: VisitorDetail) {
  mesh.visible = detail !== "far";
  if (mesh.visible) mesh.geometry = detail === "near" ? geometry : (mediumGeometry ??= buildVisitorSatchelGeometry(true));
}

export function VisitorSatchel({ scene, meshRef }: { scene: Object3D; meshRef?: Ref<Mesh> }) {
  const followSpine = useMemo(() => {
    const bone = scene.getObjectByName("spine");
    if (!bone) return null;
    bone.updateWorldMatrix(true, false);
    const restOffset = bone.matrixWorld.clone().invert().multiply(scene.matrixWorld);
    // Draw from the final animated pose, outside the GLB's material traversal.
    return function (this: Mesh) {
      this.matrixWorld.multiplyMatrices(bone.matrixWorld, restOffset);
    };
  }, [scene]);

  if (!followSpine) return null;
  return <mesh name="VisitorSatchel" ref={meshRef} geometry={geometry} matrixAutoUpdate={false} matrixWorldAutoUpdate={false}
    frustumCulled={false} onBeforeRender={followSpine}>
    <meshStandardMaterial vertexColors roughness={0.85} />
  </mesh>;
}
