import type { AnimationClip } from "three";

/** Adjust the root keys on a private clip so the mixer also blends the floor height. */
export function offsetWaveRoot(clip: AnimationClip, offset: number) {
  const index = clip.tracks.findIndex(track => track.name === "root.position" && track.getValueSize() === 3);
  if (index < 0) return clip;
  const corrected = clip.clone();
  const heights = corrected.tracks[index].values;
  for (let i = 1; i < heights.length; i += 3) heights[i] += offset;
  return corrected;
}
