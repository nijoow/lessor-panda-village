"use client";

import { addAfterEffect, useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import type { Camera } from "three";
import { OrbitControls } from "three-stdlib";
import { PHOTO_VIEWS, type PhotoView } from "@/constants/world/photoViews";
import { usePhotoStore } from "@/stores/photoStore";

export function framePhoto(camera: Camera, controls: OrbitControls, view: PhotoView) {
  const position = camera.position.clone();
  const rotation = camera.quaternion.clone();
  const enabled = controls.enabled;
  controls.enabled = false;
  const preset = PHOTO_VIEWS[view];
  camera.position.set(...preset.position);
  camera.lookAt(...preset.target);
  camera.updateMatrixWorld();
  return () => {
    camera.position.copy(position);
    camera.quaternion.copy(rotation);
    camera.updateMatrixWorld();
    controls.enabled = enabled;
  };
}

// R3F runs after-effects after both its default renderer and the optional composer.
export function capturePhoto(gl: { domElement: HTMLCanvasElement; getContext(): WebGLRenderingContext }, signal: AbortSignal) {
  return new Promise<Blob>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const unsubscribe = addAfterEffect(() => {
      unsubscribe();
      signal.removeEventListener("abort", abort);
      try {
        if (gl.getContext().isContextLost()) throw new Error("WebGL context lost");
        gl.domElement.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG capture failed")), "image/png");
      } catch (error) { reject(error); }
    });
    function abort() { unsubscribe(); reject(signal.reason); }
    signal.addEventListener("abort", abort, { once: true });
  });
}

export function PhotoCamera() {
  const view = usePhotoStore(s => s.view);
  const camera = useThree(s => s.camera);
  const controls = useThree(s => s.controls);
  const gl = useThree(s => s.gl);
  useLayoutEffect(() => {
    if (!view || !(controls instanceof OrbitControls)) return;
    const restore = framePhoto(camera, controls, view);
    const controller = new AbortController();
    usePhotoStore.setState({ capture: () => capturePhoto(gl, controller.signal) });
    return () => {
      controller.abort();
      restore();
      usePhotoStore.setState({ capture: null });
    };
  }, [camera, controls, gl, view]);
  return null;
}
