"""Smooth remaining lower-cheek profile UV stretch lines on top of canon-polish-v8 atlases."""
from pathlib import Path
import io
import json
import struct
import sys
from PIL import Image, ImageFilter


def unpack(path):
  data = path.read_bytes()
  size = struct.unpack_from('<I', data, 12)[0]
  doc = json.loads(data[20:20 + size])
  mat = doc['materials'][0]
  pbr = mat['pbrMetallicRoughness']
  maps = {}
  for name, tex in [
    ('color', pbr['baseColorTexture']),
    ('normal', mat['normalTexture']),
    ('orm', pbr['metallicRoughnessTexture']),
  ]:
    idx = doc['textures'][tex['index']]['source']
    view = doc['bufferViews'][doc['images'][idx]['bufferView']]
    start = 28 + size + view.get('byteOffset', 0)
    maps[name] = Image.open(io.BytesIO(data[start:start + view['byteLength']])).convert('RGB')
  return maps


def _smooth(a, b, x):
  t = max(0.0, min(1.0, (x - a) / (b - a)))
  return t * t * (3.0 - 2.0 * t)


def _paste_gutter(atlas, tile, x0, y0, pad_px):
  w, h = tile.size
  x1, y1 = x0 + w, y0 + h
  atlas.paste(tile, (x0, y0))
  atlas.paste(tile.crop((0, 0, 1, h)).resize((pad_px, h)), (x0 - pad_px, y0))
  atlas.paste(tile.crop((w - 1, 0, w, h)).resize((pad_px, h)), (x1, y0))
  atlas.paste(tile.crop((0, 0, w, 1)).resize((w, pad_px)), (x0, y0 - pad_px))
  atlas.paste(tile.crop((0, h - 1, w, h)).resize((w, pad_px)), (x0, y1))


def refine_lower_profile_margins(maps):
  x0, y0, x1, y1 = 8, 8, 1272, 756
  fw, fh = x1 - x0, y1 - y0
  col_im = maps['color']
  col_tile = col_im.crop((x0, y0, x1, y1))
  col_blur = col_tile.filter(ImageFilter.GaussianBlur(4.2))
  col_raw = bytearray(col_tile.tobytes())
  blur_raw = col_blur.tobytes()
  for py in range(fh):
    v = py / (fh - 1)
    if v < 0.50:
      continue
    wv = _smooth(0.50, 0.60, v)
    row = py * fw
    for px in range(fw):
      u = px / (fw - 1)
      d = abs(u - 0.5)
      if d <= 0.32:
        continue
      off = (row + px) * 3
      if col_raw[off + 2] > 80:
        continue
      w = _smooth(0.32, 0.40, d) * wv
      for k in range(3):
        col_raw[off + k] = round(col_raw[off + k] * (1.0 - 0.85 * w) + blur_raw[off + k] * (0.85 * w))
  _paste_gutter(col_im, Image.frombytes('RGB', (fw, fh), bytes(col_raw)), x0, y0, 5)

  nrm_im = maps['normal']
  s = nrm_im.width / 2048.0
  nx0, ny0, nx1, ny1 = round(x0 * s), round(y0 * s), round(x1 * s), round(y1 * s)
  nw, nh = nx1 - nx0, ny1 - ny0
  nrm_raw = bytearray(nrm_im.crop((nx0, ny0, nx1, ny1)).tobytes())
  neutral = (128, 128, 255)
  for py in range(nh):
    v = py / (nh - 1)
    if v < 0.50:
      continue
    wv = _smooth(0.50, 0.60, v)
    row = py * nw
    for px in range(nw):
      u = px / (nw - 1)
      d = abs(u - 0.5)
      if d <= 0.32:
        continue
      w = _smooth(0.32, 0.40, d) * wv * 0.92
      off = (row + px) * 3
      for k in range(3):
        nrm_raw[off + k] = round(nrm_raw[off + k] * (1.0 - w) + neutral[k] * w)
  _paste_gutter(nrm_im, Image.frombytes('RGB', (nw, nh), bytes(nrm_raw)), nx0, ny0, max(1, round(4 * s)))


def run(src, out):
  out.mkdir(exist_ok=True, parents=True)
  for who in ('Repa', 'Remi'):
    maps = unpack(src / (who + '.glb'))
    refine_lower_profile_margins(maps)
    for kind, atlas in maps.items():
      atlas.save(out / f'{who}-{kind}.png', optimize=True)


if __name__ == '__main__':
  run(*map(Path, sys.argv[1:]))
