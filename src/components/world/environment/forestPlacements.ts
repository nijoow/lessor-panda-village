import assets from "@/constants/assets.json";
import { TREES } from "@/constants/world";
import { staticInstance, type StaticInstanceRecord } from "./instanceData";
import { treeVariation } from "./placements";

// Each stand is shared by the trunk, crown, and both distance levels.
export const FOREST_STANDS = (["cherry", "pine"] as const).flatMap(species => {
  const spec = assets.forest[species];
  const stands = spec.forms.map(form => ({ form, detailDistance: spec.detailDistance, records: [] as StaticInstanceRecord[] }));
  TREES.filter(t => (t.variant ?? "pine") === species).forEach((tree, i) => {
    const variation = treeVariation(i, species === "cherry" ? 900 : 0);
    const formIndex = species === "cherry" ? i % 2 : Number(variation.spin > Math.PI);
    stands[formIndex].records.push(staticInstance({
      position: [tree.x, 0, tree.z],
      rotation: [0, variation.spin, 0],
      scale: [tree.scale * variation.wide, tree.scale * variation.tall, tree.scale * variation.deep],
    }));
  });
  return stands;
});
