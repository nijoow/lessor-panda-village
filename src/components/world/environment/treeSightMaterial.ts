import { MeshStandardMaterial, Vector4, type BufferGeometry, type MeshStandardMaterialParameters } from "three";
import { worldFrameState } from "@/runtime/worldFrameState";

// The radius includes the ears, shoulders and feet about the visitor's torso.
export const TREE_SIGHT = { torsoHeight: 1.25, bodyRadius: 1.55, feather: 1.15 };

export function treeSightMaterial(geometry: BufferGeometry, parameters: MeshStandardMaterialParameters | MeshStandardMaterial) {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const sphere = geometry.boundingSphere!;
  const bounds = new Vector4(sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius);
  const material = "isMeshStandardMaterial" in parameters ? parameters.clone() : new MeshStandardMaterial(parameters);
  material.customProgramCacheKey = () => "instanced-tree-visitor-sight-v1";
  material.onBeforeCompile = (shader) => {
    // The player object is stable and the renderer uploads its current coordinates.
    shader.uniforms.treeVisitor = { value: worldFrameState.player };
    shader.uniforms.treeLocalBounds = { value: bounds };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `
      #include <common>
      uniform vec3 treeVisitor;
      uniform vec4 treeLocalBounds;
      varying vec2 vTreeSight;
    `).replace("#include <project_vertex>", `
      #include <project_vertex>
      vec3 torso = treeVisitor + vec3(0.0, ${TREE_SIGHT.torsoHeight}, 0.0);
      vTreeSight = vec2(1.0, -(viewMatrix * vec4(torso, 1.0)).z);
      #ifdef USE_INSTANCING
        mat4 treeToWorld = modelMatrix * instanceMatrix;
        vec3 toTree = (treeToWorld * vec4(treeLocalBounds.xyz, 1.0)).xyz - cameraPosition;
        vec3 toVisitor = torso - cameraPosition;
        float t = clamp(dot(toTree, toVisitor) / max(dot(toVisitor, toVisitor), 0.001), 0.0, 1.0);
        float scaleSquared = max(dot(treeToWorld[0].xyz, treeToWorld[0].xyz),
          max(dot(treeToWorld[1].xyz, treeToWorld[1].xyz), dot(treeToWorld[2].xyz, treeToWorld[2].xyz)));
        float reach = treeLocalBounds.w * sqrt(scaleSquared) + t * ${TREE_SIGHT.bodyRadius};
        vTreeSight.x = smoothstep(reach, reach + ${TREE_SIGHT.feather}, length(toTree - t * toVisitor));
      #endif
    `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
      #include <common>
      varying vec2 vTreeSight;
    `).replace("#include <clipping_planes_fragment>", `
      #include <clipping_planes_fragment>
      if (vTreeSight.x < 1.0 && vViewPosition.z < vTreeSight.y) {
        // One screen-space pattern for overlapping boughs. Discard also frees
        // the depth pixel; shadow maps still use the original solid geometry.
        float threshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (vTreeSight.x <= threshold) discard;
      }
    `);
  };
  return material;
}
