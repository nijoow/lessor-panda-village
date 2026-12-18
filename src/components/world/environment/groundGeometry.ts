import { PlaneGeometry } from "three";
import { GROUND_SIZE } from "@/constants/world/bounds";
import { WIND_HILL, windHillHeight } from "@/constants/world/windPass";

// Keep the unbroken grass UVs and a single ground draw call. Only the hill
// needs interior samples; the surrounding apron stays flat.
export function buildGroundGeometry() {
  const { width, depth, centerX, centerZ } = GROUND_SIZE;
  const axis = (center: number, size: number, summit: number, radius: number) => [
    center - size / 2,
    ...Array.from({ length: 2 * radius + 1 }, (_, i) => summit - radius + i),
    center + size / 2,
  ];
  const xs = axis(centerX, width, WIND_HILL.x, WIND_HILL.radiusX);
  const zs = axis(centerZ, depth, WIND_HILL.z, WIND_HILL.radiusZ);
  const ground = new PlaneGeometry(1, 1, xs.length - 1, zs.length - 1);
  const { position, uv } = ground.attributes;
  zs.forEach((z, row) => xs.forEach((x, col) => {
    const i = row * xs.length + col;
    position.setXYZ(i, x, windHillHeight(x, z) - 0.01, z);
    uv.setXY(i, (x - xs[0]) / width, 1 - (z - zs[0]) / depth);
  }));
  ground.computeVertexNormals();
  return ground;
}
