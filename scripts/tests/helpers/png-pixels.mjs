import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';

// Read the actual exported PNG, including scanline filters, without a renderer
// or a new package dependency. Only the exporter's 8-bit RGB/RGBA format is used.
export function pngPixels(bytes) {
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  assert.equal(bytes[24], 8); assert.equal(bytes[28], 0);
  const channels = bytes[25] === 6 ? 4 : bytes[25] === 2 ? 3 : 0;
  assert.ok(channels); const chunks = [];
  for (let offset = 8; offset < bytes.length;) {
    const size = bytes.readUInt32BE(offset), type = bytes.subarray(offset + 4, offset + 8).toString();
    if (type === 'IDAT') chunks.push(bytes.subarray(offset + 8, offset + 8 + size));
    offset += size + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks)), stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  const paeth = (a, b, c) => { const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c); return x <= y && x <= z ? a : y <= z ? b : c; };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x, left = x >= channels ? pixels[at - channels] : 0, up = y ? pixels[at - stride] : 0, corner = y && x >= channels ? pixels[at - stride - channels] : 0;
      const predictor = [0, left, up, Math.floor((left + up) / 2), paeth(left, up, corner)][filter];
      assert.notEqual(predictor, undefined); pixels[at] = raw[y * (stride + 1) + x + 1] + predictor;
    }
  }
  return (u, v) => { const x = Math.max(0, Math.min(width - 1, Math.round(u * width - .5))), y = Math.max(0, Math.min(height - 1, Math.round(v * height - .5))); return [...pixels.subarray((y * width + x) * channels, (y * width + x) * channels + 3)]; };
}
