import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(createRequire(import.meta.url).resolve("next"));
const sharp = require("sharp");
const file = fileURLToPath(new URL("../../public/textures/sky/cloud-banks.webp", import.meta.url));

test("each cloud view has transparent atlas gutters, soft edges and a shaded interior", async () => {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [960, 360, 4]);
  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < 3; column++) {
      let partial = 0, shaded = 0, sunlit = 0;
      for (let y = 0; y < 180; y++) {
        for (let x = 0; x < 320; x++) {
          const offset = ((row * 180 + y) * info.width + column * 320 + x) * 4;
          const light = data[offset], alpha = data[offset + 3];
          // Transparent guard pixels keep neighbouring views out of mipmapped edges.
          if (x < 6 || x >= 314 || y < 6 || y >= 174) assert.equal(alpha, 0);
          if (alpha > 20 && alpha < 200) partial++;
          if (alpha > 200 && light < 115) shaded++;
          if (alpha > 100 && light > 145) sunlit++;
        }
      }
      assert.ok(partial > 200 && shaded > 100 && sunlit > 100,
        `bank ${column}, view ${row}: ${partial} feathered, ${shaded} shaded, ${sunlit} sunlit pixels`);
    }
  }
});
