import { RIVERSIDE } from "./riverside";
import { riverSections } from "./riverbanks";

const START_Z = 19.2;
const END_Z = 24.6;
export const PETAL_LANDING_LENGTH = END_Z - START_Z;
export const PETAL_LANDING_CENTER = { x: -29.6, z: (START_Z + END_Z) / 2 };

const sections = riverSections(RIVERSIDE.rivers![0]).filter(p => p.z >= 15 && p.z <= 30);

// The collision ribbon and the visible shoreline use these same bank vertices.
function shoreX(z: number, bank: "left" | "right") {
  const i = sections.findIndex(p => p[bank].z >= z);
  if (i < 0) return sections[sections.length - 1][bank].x;
  if (i === 0) return sections[0][bank].x;
  const a = sections[i - 1][bank], b = sections[i][bank];
  return a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z);
}

export function petalLaunchPosition(x: number, z: number) {
  if (z < START_Z - 0.35 || z > END_Z + 0.35) return null;
  const inland = x - shoreX(z, "left");
  if (inland < 0 || inland > 2.75) return null;
  return Math.max(0, Math.min(1, (z - START_Z) / PETAL_LANDING_LENGTH));
}

export function petalCoursePoint(position: number, progress: number) {
  const z = START_Z + position * PETAL_LANDING_LENGTH;
  const near = shoreX(z, "left") - 0.45;
  const far = shoreX(z, "right") + 0.58;
  return { x: near + (far - near) * progress, z };
}
