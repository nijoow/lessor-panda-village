"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, Scene, Sprite, SRGBColorSpace, Vector3 } from "three";
import { getNicknameColor } from "@/utils/color";

const HEIGHT = 19;
const GAP = 3;
const FONT = '700 12px "Maplestory", "NanumSquareRound", sans-serif';
type Label = { left: number; right: number; y: number };
const frames = new WeakMap<Scene, { time: number; labels: Label[] }>();

// Try one neighbouring slot on either side, keeping chatting visitors on the same baseline.
export function placeNameplate(x: number, y: number, width: number, viewport: number, labels: Label[]) {
  const half = width / 2;
  const overlaps = (center: number, label: Label) => Math.abs(y - label.y) < HEIGHT + 1 &&
    center + half + GAP > label.left && center - half - GAP < label.right;
  const blocker = labels.find(label => overlaps(x, label));
  if (!blocker) return x;
  const left = Math.floor(blocker.left - GAP - half), right = Math.ceil(blocker.right + GAP + half);
  const candidates = x - left < right - x ? [left, right] : [right, left];
  return candidates.find(center => center >= half && center <= viewport - half &&
    !labels.some(label => overlaps(center, label))) ?? null;
}

function drawNameplate(id: string, name: string) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.font = FONT;
  const width = Math.ceil(ctx.measureText(name).width) + 22;
  canvas.width = width * 2;
  canvas.height = HEIGHT * 2;
  ctx.scale(2, 2);
  ctx.fillStyle = "rgba(63, 71, 60, .94)";
  ctx.beginPath();
  ctx.roundRect(0, 0, width, HEIGHT, 7);
  ctx.fill();
  ctx.fillStyle = getNicknameColor(id);
  ctx.beginPath();
  ctx.arc(7, HEIGHT / 2, 2.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = FONT;
  ctx.fillStyle = "#fff8e8";
  ctx.textBaseline = "middle";
  ctx.fillText(name, 14, HEIGHT / 2);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { texture, width };
}

export function VisitorNameplate({ id, nickname }: { id: string; nickname: string }) {
  const sprite = useRef<Sprite>(null);
  const point = useRef(new Vector3());
  const rect = useRef<Label>({ left: 0, right: 0, y: 0 });
  const [badge, setBadge] = useState<ReturnType<typeof drawNameplate>>(null);
  useEffect(() => {
    let active = true;
    let next: ReturnType<typeof drawNameplate> = null;
    if (nickname) void document.fonts.load(FONT, nickname).catch(() => {}).then(() => {
      if (active) {
        next = drawNameplate(id, nickname);
        setBadge(next);
      }
    });
    return () => { active = false; next?.texture.dispose(); };
  }, [id, nickname]);

  useFrame(({ camera, clock, scene, size }) => {
    const label = sprite.current;
    if (!label || !badge) return;
    label.visible = false;
    for (let parent = label.parent; parent; parent = parent.parent) if (!parent.visible) return;
    const ndc = label.getWorldPosition(point.current).project(camera);
    if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1 || Math.abs(ndc.z) > 1) return;
    let frame = frames.get(scene);
    if (!frame) {
      frame = { time: clock.elapsedTime, labels: [] };
      frames.set(scene, frame);
    }
    if (frame.time !== clock.elapsedTime) {
      frame.time = clock.elapsedTime;
      frame.labels.length = 0;
    }
    const x = (ndc.x + 1) * size.width / 2, y = (1 - ndc.y) * size.height / 2;
    const center = placeNameplate(x, y, badge.width, size.width, frame.labels);
    if (center === null) return;
    // Non-attenuating sprites use camera projection scale. Keep both townsfolk and visitor type at 12 CSS px.
    const unit = 2 / (size.height * camera.projectionMatrix.elements[5]);
    label.scale.set(badge.width * unit, HEIGHT * unit, 1);
    label.center.x = 0.5 - (center - x) / badge.width;
    label.visible = true;
    rect.current.left = center - badge.width / 2;
    rect.current.right = center + badge.width / 2;
    rect.current.y = y;
    frame.labels.push(rect.current);
  });

  if (!badge || !nickname) return null;
  return <sprite ref={sprite}>
    <spriteMaterial map={badge.texture} sizeAttenuation={false} depthWrite={false} transparent toneMapped={false} />
  </sprite>;
}
