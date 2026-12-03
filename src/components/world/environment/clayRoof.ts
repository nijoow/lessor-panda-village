import { MeshStandardMaterial, type Material } from "three";

/** The cottage has a single painted atlas. Keep its original tile shading and PBR maps. */
export function clayRoof(material: Material) {
  if (!(material instanceof MeshStandardMaterial)) return;
  material.customProgramCacheKey = () => "cottage-clay-tiles";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = "varying float vHouseHeight;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvHouseHeight = position.y;",
    );
    shader.fragmentShader = "varying float vHouseHeight;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      // Blue slate occupies the roof, above the eaves in mesh-local coordinates.
      // The shoulders of this mask keep weathered wood trim and chimney stone intact.
      vec3 slate = diffuseColor.rgb;
      vec2 cool = (slate.bg - slate.rr) / max(slate.b, 0.015);
      float tile = smoothstep(-0.16, -0.13, vHouseHeight)
                 * smoothstep(0.16, 0.51, cool.x) * smoothstep(0.04, 0.19, cool.y);
      diffuseColor.rgb = mix(slate, slate.bgr * vec3(1.33, 0.79, 1.04), tile);`,
    );
  };
}
