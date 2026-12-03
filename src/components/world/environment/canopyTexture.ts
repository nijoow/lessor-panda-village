import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

// A small shared colour wash follows each crown lobe's own UVs. Mipmaps
// dissolve the individual leaves into larger masses on distant hillsides.
export function createCanopyTexture() {
  const canvas = document.createElement("canvas");
  const size = 256;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#eeeeeb";
  ctx.fillRect(0, 0, size, size);

  let seed = 3259;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const washes = ["#c9d1cb", "#d7dbd1", "#f8f7e9", "#fffff4"];
  for (let cluster = 0; cluster < 84; cluster++) {
    const x = random() * size, y = 15 + random() * (size - 30);
    const inclination = random() * Math.PI - 0.5;
    const length = 5 + random() * 9;
    ctx.fillStyle = washes[cluster % washes.length];
    for (let leaf = 0; leaf < 4; leaf++) {
      const angle = inclination + (leaf - 1.5) * 0.56;
      for (const wrap of [-size, 0, size]) {
        ctx.save();
        ctx.translate(x + wrap, y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(length * 0.23, -5, length * 0.82, -3, length, 0);
        ctx.bezierCurveTo(length * 0.67, 4, length * 0.28, 4, 0, 0);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  return texture;
}
