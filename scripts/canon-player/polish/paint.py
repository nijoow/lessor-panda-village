"""Paint a uniform-roughness 2-band tail, isotropic fur, and stripe-free profile margins."""
from pathlib import Path
import io
import json
import random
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
    for name, tex in [('color', pbr['baseColorTexture']), ('normal', mat['normalTexture']), ('orm', pbr['metallicRoughnessTexture'])]:
        idx = doc['textures'][tex['index']]['source']
        view = doc['bufferViews'][doc['images'][idx]['bufferView']]
        start = 28 + size + view.get('byteOffset', 0)
        maps[name] = Image.open(io.BytesIO(data[start:start + view['byteLength']])).convert('RGB')
    return maps


def _smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def _bicubic_noise(rng, w, h, cx, cy):
    gw = max(3, round(w / cx))
    gh = max(3, round(h / cy))
    raw = bytes(rng.randrange(256) for _ in range(gw * gh))
    im = Image.frombytes('L', (gw, gh), raw).resize((w, h), Image.Resampling.BICUBIC)
    vals = [b / 127.5 - 1.0 for b in im.tobytes()]
    mean = sum(vals) / len(vals)
    return [v - mean for v in vals]


def _paste_gutter(atlas, tile, x0, y0, pad_px):
    w, h = tile.size
    x1, y1 = x0 + w, y0 + h
    atlas.paste(tile, (x0, y0))
    atlas.paste(tile.crop((0, 0, 1, h)).resize((pad_px, h)), (x0 - pad_px, y0))
    atlas.paste(tile.crop((w - 1, 0, w, h)).resize((pad_px, h)), (x1, y0))
    atlas.paste(tile.crop((0, 0, w, 1)).resize((w, pad_px)), (x0, y0 - pad_px))
    atlas.paste(tile.crop((0, h - 1, w, h)).resize((w, pad_px)), (x0, y1))


def _paint_tail(atlas, kind, who):
    w = atlas.width
    x0, y0, x1, y1 = (round(v * w / 2048) for v in (972, 1160, 2043, 1472))
    tw, th = x1 - x0, y1 - y0
    if kind == 'color':
        centers = (.253, .416, .584, .762) if who == 'Repa' else (.251, .418, .587, .767)
        a, b, c, d = centers
        base = (245.0, 125.0 if who == 'Remi' else 124.0, 41.0 if who == 'Remi' else 44.0)
        dark_rgb = (124.0, 64.0, 35.0)
        row = bytearray()
        for px in range(x0, x1):
            u = (px * (2048 / w) + 0.5 - 975.5) / 1064.0

            def edge(v):
                return max(0.0, min(1.0, (u - v) * 1064.0 + 0.5))

            dark = edge(a) - edge(b) + edge(c) - edge(d)
            for k in range(3):
                row.append(max(0, min(255, round(base[k] + (dark_rgb[k] - base[k]) * dark))))
        patch = Image.frombytes('RGB', (tw, 1), bytes(row)).resize((tw, th), Image.Resampling.NEAREST)
    else:
        fill = (128, 128, 255) if kind == 'normal' else (255, 207, 0)
        patch = Image.new('RGB', (tw, th), fill)
    atlas.paste(patch, (x0, y0))


def _paint_fur(maps, who):
    rng = random.Random(20261124 if who == 'Repa' else 20261125)
    x0, y0, x1, y1 = 8, 774, 1016, 1148
    fw, fh = x1 - x0, y1 - y0
    # Back-head fur UV density is ~1.37:1 (not 4:1); match world-space isotropy.
    slow = _bicubic_noise(rng, fw, fh, 58.0 * 1.35, 58.0)
    soft = _bicubic_noise(rng, fw, fh, 18.0 * 1.35, 18.0)
    fine = _bicubic_noise(rng, fw, fh, 5.0 * 1.35, 5.0)

    base = (245.0, 125.0 if who == 'Remi' else 124.0, 41.0 if who == 'Remi' else 44.0)
    color_buf = bytearray(fw * fh * 3)
    orm_buf = bytearray(fw * fh * 3)
    height = [0.0] * (fw * fh)
    for idx in range(fw * fh):
        sl, sf, fn = slow[idx], soft[idx], fine[idx]
        d = 0.8 * sl + 0.5 * sf + 0.3 * fn
        off = idx * 3
        color_buf[off] = max(0, min(255, round(base[0] + d * 0.81)))
        color_buf[off + 1] = max(0, min(255, round(base[1] + d * 1.00)))
        color_buf[off + 2] = max(0, min(255, round(base[2] + d * 0.71)))
        r = 0.81 + 0.015 * sf + 0.006 * fn
        orm_buf[off] = 255
        orm_buf[off + 1] = max(0, min(255, round(r * 255.0)))
        orm_buf[off + 2] = 0
        height[idx] = 0.018 * (0.35 * fn + 0.35 * sf + 0.30 * sl)

    nrm_buf = bytearray(fw * fh * 3)
    for py in range(fh):
        ym = py - 1 if py > 0 else 0
        yp = py + 1 if py < fh - 1 else fh - 1
        row = py * fw
        row_m = ym * fw
        row_p = yp * fw
        dy_scale = 0.5 if (0 < py < fh - 1) else 1.0
        for px in range(fw):
            xm = px - 1 if px > 0 else 0
            xp = px + 1 if px < fw - 1 else fw - 1
            dx_scale = 0.5 if (0 < px < fw - 1) else 1.0
            dx = (height[row + xp] - height[row + xm]) * dx_scale / 1.35
            dy = (height[row_p + px] - height[row_m + px]) * dy_scale
            inv = 1.0 / (dx * dx + dy * dy + 1.0) ** 0.5
            off = (row + px) * 3
            nrm_buf[off] = max(0, min(255, round(127.5 + 127.5 * (-dx * inv))))
            nrm_buf[off + 1] = max(0, min(255, round(127.5 + 127.5 * (dy * inv))))
            nrm_buf[off + 2] = max(0, min(255, round(127.5 + 127.5 * inv)))

    color_tile = Image.frombytes('RGB', (fw, fh), bytes(color_buf))
    _paste_gutter(maps['color'], color_tile, x0, y0, 5)

    for kind, buf in (('orm', orm_buf), ('normal', nrm_buf)):
        im = maps[kind]
        s = im.width / 2048.0
        sx0, sy0 = round(x0 * s), round(y0 * s)
        sx1, sy1 = round(x1 * s), round(y1 * s)
        tile = Image.frombytes('RGB', (fw, fh), bytes(buf)).resize((sx1 - sx0, sy1 - sy0), Image.Resampling.LANCZOS)
        _paste_gutter(im, tile, sx0, sy0, max(1, round(4 * s)))


def _soften_face_profile_margins(maps, who):
    """Damp foreshortened normal/color grain on the side margins of the face tile (|u - 0.5| > 0.30)
    where orthographic front UVs stretch 4-6x in profile, without touching cheeks, blush, eyes, or muzzle."""
    x0, y0, x1, y1 = 8, 8, 1272, 756
    fw, fh = x1 - x0, y1 - y0
    col_im = maps['color']
    col_tile = col_im.crop((x0, y0, x1, y1))
    col_blur = col_tile.filter(ImageFilter.GaussianBlur(3.0))
    col_raw = bytearray(col_tile.tobytes())
    blur_raw = col_blur.tobytes()
    for py in range(fh):
        v = py / (fh - 1)
        row = py * fw
        for px in range(fw):
            u = px / (fw - 1)
            d = abs(u - 0.5)
            if d <= 0.30:
                continue
            off = (row + px) * 3
            # Preserve the cream cheek fur scallops (high green/blue channel).
            if col_raw[off + 2] > 90:
                continue
            w = _smooth(0.30, 0.38, d) * (1.0 if v < 0.56 else 0.35)
            for k in range(3):
                col_raw[off + k] = round(col_raw[off + k] * (1.0 - 0.80 * w) + blur_raw[off + k] * (0.80 * w))
    _paste_gutter(col_im, Image.frombytes('RGB', (fw, fh), bytes(col_raw)), x0, y0, 5)

    nrm_im = maps['normal']
    s = nrm_im.width / 2048.0
    nx0, ny0, nx1, ny1 = round(x0 * s), round(y0 * s), round(x1 * s), round(y1 * s)
    nw, nh = nx1 - nx0, ny1 - ny0
    nrm_raw = bytearray(nrm_im.crop((nx0, ny0, nx1, ny1)).tobytes())
    neutral = (128, 128, 255)
    for py in range(nh):
        row = py * nw
        for px in range(nw):
            u = px / (nw - 1)
            d = abs(u - 0.5)
            if d <= 0.30:
                continue
            w = _smooth(0.30, 0.38, d) * 0.88
            off = (row + px) * 3
            for k in range(3):
                nrm_raw[off + k] = round(nrm_raw[off + k] * (1.0 - w) + neutral[k] * w)
    _paste_gutter(nrm_im, Image.frombytes('RGB', (nw, nh), bytes(nrm_raw)), nx0, ny0, max(1, round(4 * s)))


def run(src, out):
    out.mkdir(exist_ok=True, parents=True)
    for who in ('Repa', 'Remi'):
        maps = unpack(src / (who + '.glb'))
        for kind, atlas in maps.items():
            _paint_tail(atlas, kind, who)
        _paint_fur(maps, who)
        _soften_face_profile_margins(maps, who)
        for kind, atlas in maps.items():
            atlas.save(out / f'{who}-{kind}.png', optimize=True)


if __name__ == '__main__':
    run(*map(Path, sys.argv[1:]))
