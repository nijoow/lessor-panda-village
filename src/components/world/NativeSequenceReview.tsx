"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { BENCHES } from "@/constants/world";
import { worldFrameState } from "@/runtime/worldFrameState";

export interface SequenceCommand { revision: number; time: number }
interface Props {
  asset: "volume-v6" | "volume-v7" | "volume-v8";
  playing: boolean;
  command: SequenceCommand;
  onSample: (text: string) => void;
}

/** Isolated authored motion review. This does not drive the multiplayer controller. */
export function NativeSequenceReview({ asset, playing, command, onSample }: Props) {
  const { scene, animations } = useGLTF(`/api/local-player-review?asset=${asset}`);
  const model = useMemo(() => {
    const copy = clone(scene);
    copy.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    return copy;
  }, [scene]);
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
  const clip = animations.find(a => a.name === "RepaV6ReviewSequence");
  const time = useRef(0);
  const nextSample = useRef(0);
  const durations = useRef<number[]>([]);
  useEffect(() => {
    if (!clip) return;
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    return () => { mixer.stopAllAction(); mixer.uncacheRoot(model); worldFrameState.resetPlayer(); };
  }, [clip, mixer, model]);
  useEffect(() => {
    time.current = THREE.MathUtils.clamp(command.time, 0, clip?.duration ?? 0);
    if (clip) {
      mixer.clipAction(clip).reset().play();
      mixer.setTime(time.current);
    }
    worldFrameState.invalidateShadows();
  }, [command, clip, mixer]);
  useFrame((state, delta) => {
    if (!clip) return;
    if (playing && time.current < clip.duration) {
      time.current = Math.min(clip.duration, time.current + Math.min(delta, .1));
      mixer.setTime(time.current);
      worldFrameState.invalidateShadows();
    }
    if (delta < .5) durations.current.push(delta * 1000);
    if (durations.current.length > 600) durations.current.shift();
    if (state.clock.elapsedTime >= nextSample.current) {
      const sorted = [...durations.current].sort((a, b) => a - b);
      const v7 = asset !== "volume-v6";
      const phase = time.current < .8 ? "대기" : time.current < 2.6 ? "걷기" : time.current < 2.9 ? "정지" : time.current < 4.1 ? "방향 전환" : time.current < (v7 ? 6.1 : 5.5) ? "착석" : time.current < (v7 ? 7.3 : 6.7) ? "앉아 있기" : time.current < (v7 ? 9.3 : 7.9) ? "기립" : "대기";
      onSample(`입체 후보 ${asset === "volume-v8" ? "v8f" : v7 ? "v7j" : "v6f"} · ${phase} · ${time.current.toFixed(2)} / ${clip.duration.toFixed(2)}초 | ${sorted.length}프레임 p50 ${(sorted[Math.floor(sorted.length * .5)] ?? 0).toFixed(1)}ms / p95 ${(sorted[Math.floor(sorted.length * .95)] ?? 0).toFixed(1)}ms · ${state.gl.info.render.triangles.toLocaleString()} tris · 동작 검토용, 컨트롤러/멀티플레이 미연결`);
      nextSample.current = state.clock.elapsedTime + .2;
    }
  });
  const bench = BENCHES[0];
  return <group position={[bench.x, 0, bench.z]} rotation={[0, bench.rotation, 0]}>
    <primitive object={model} dispose={null} />
  </group>;
}
