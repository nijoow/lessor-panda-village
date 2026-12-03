import { Fog, Frustum, Matrix4, Quaternion, Vector3, type Camera, type Scene, type Sphere } from "three";
import {
  WORLD_FOG,
  SCENERY_CULL_MARGIN,
  SCENERY_CULL_UPDATE_DISTANCE,
} from "@/constants/rendering";

export const getFogFar = (scene: Scene) =>
  scene.fog instanceof Fog ? scene.fog.far : WORLD_FOG.day.far;

/** Linear fog is measured in view-space depth; keep visible edges of a sphere. */
export const fogSphereVisible = (
  depth: number,
  radius: number,
  far: number,
  margin = SCENERY_CULL_MARGIN,
) => depth - radius <= far + margin;

const CULL_TURN_RADIANS = .01;
const viewProjection = new Matrix4();

/** Both instanced scenery and grouped scenery refresh at the same camera thresholds. */
export class CullingCheckpoint {
  private position = new Vector3(Infinity, Infinity, Infinity);
  private quaternion = new Quaternion();
  private fogFar = -1;
  private cullToView = false;
  private projection = new Matrix4();
  private frustum = new Frustum();

  needsUpdate(camera: Camera, fogFar: number, cullToView = false) {
    return !(
      this.position.distanceToSquared(camera.position) < SCENERY_CULL_UPDATE_DISTANCE ** 2 &&
      Math.abs(fogFar - this.fogFar) < 0.5 &&
      this.quaternion.angleTo(camera.quaternion) < CULL_TURN_RADIANS &&
      this.cullToView === cullToView &&
      (!cullToView || this.projection.equals(camera.projectionMatrix))
    );
  }

  capture(camera: Camera, fogFar: number, cullToView = false) {
    this.position.copy(camera.position);
    this.quaternion.copy(camera.quaternion);
    this.fogFar = fogFar;
    this.cullToView = cullToView;
    if (cullToView) {
      this.projection.copy(camera.projectionMatrix);
      this.frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(this.projection, camera.matrixWorldInverse),
        camera.coordinateSystem, camera.reversedDepth);
    }
  }

  includesSphere(sphere: Sphere) {
    if (!this.cullToView) return true;
    // Translation and rotation can accumulate before the next checkpoint.
    // At an oblique screen edge even a small turn sweeps a distant crown several metres.
    const paddedRadius = sphere.radius + SCENERY_CULL_UPDATE_DISTANCE +
      CULL_TURN_RADIANS * this.position.distanceTo(sphere.center);
    return this.frustum.planes.every(plane => plane.distanceToPoint(sphere.center) >= -paddedRadius);
  }
}
