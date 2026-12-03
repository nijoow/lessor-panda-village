"""Validate the exported textures: tail bands, fur tile, central face preservation, and distance atlases."""
from pathlib import Path
import io
import json
import struct
import sys

from PIL import Image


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


def _in_box(px, py, box):
    return box[0] <= px < box[2] and box[1] <= py < box[3]


def verify(root, source):
    report = {}
    for who in ('Repa', 'Remi'):
        before = unpack(source / (who + '.glb'))
        for target in (root, root / 'distance'):
            maps = unpack(target / (who + '.glb'))
            note = {}
            for kind, im in maps.items():
                w, h = im.size
                raw = im.tobytes()
                s = w / 2048.0
                tx0, ty0, tx1, ty1 = (round(v * s) for v in (977, 1165, 2038, 1467))
                if kind == 'color':
                    first_row = None
                    for py in range(ty0, ty1):
                        row_bands = [raw[(py * w + px) * 3] < 180 for px in range(tx0, tx1)]
                        transitions = sum(1 for a, b in zip(row_bands, row_bands[1:]) if a != b)
                        assert transitions == 4, (who, target.name, py, transitions)
                        if first_row is None:
                            first_row = row_bands
                        else:
                            assert row_bands == first_row, (who, target.name, py)
                    note['closedBrownBands'] = 2
                else:
                    exp = (128, 128, 255) if kind == 'normal' else (255, 207, 0)
                    dev = 0
                    for py in range(ty0, ty1):
                        base = py * w * 3
                        for px in range(tx0, tx1):
                            off = base + px * 3
                            dev = max(dev, abs(raw[off] - exp[0]), abs(raw[off + 1] - exp[1]), abs(raw[off + 2] - exp[2]))
                    assert dev <= 1, (who, kind, dev)
                    note[kind + 'MaxByteError'] = dev

                fx0, fy0, fx1, fy1 = (round(v * s) for v in (8, 774, 1016, 1148))
                if kind == 'color':
                    cnt = (fx1 - fx0) * (fy1 - fy0)
                    sr = sg = sb = 0
                    for py in range(fy0, fy1):
                        base = py * w * 3
                        for px in range(fx0, fx1):
                            off = base + px * 3
                            sr += raw[off]
                            sg += raw[off + 1]
                            sb += raw[off + 2]
                    mr, mg, mb = sr / cnt, sg / cnt, sb / cnt
                    er, eg, eb = (245.0, 125.0 if who == 'Remi' else 124.0, 41.0 if who == 'Remi' else 44.0)
                    assert abs(mr - er) < 1.5 and abs(mg - eg) < 1.5 and abs(mb - eb) < 1.5, (who, target.name, (mr, mg, mb))
                    note['furColorMean'] = [round(mr, 2), round(mg, 2), round(mb, 2)]
                elif kind == 'normal':
                    max_ndev = 0
                    for py in range(fy0, fy1):
                        base = py * w * 3
                        for px in range(fx0, fx1):
                            off = base + px * 3
                            max_ndev = max(max_ndev, abs(raw[off] - 128), abs(raw[off + 1] - 128))
                    assert max_ndev < 30, (who, target.name, max_ndev)
                    note['furNormalMaxDelta'] = max_ndev

                if target == root:
                    old_raw = before[kind].tobytes()
                    t_box = tuple(round(v * s) for v in (972, 1160, 2043, 1472))
                    f_box = tuple(round(v * s) for v in (3, 769, 1021, 1153))
                    face_box = tuple(round(v * s) for v in (3, 3, 1277, 761))
                    # Central 60% of face tile (eyes, brow dots, muzzle, blush) must remain byte-identical.
                    c_x0 = round((8 + 1264 * 0.21) * s)
                    c_x1 = round((8 + 1264 * 0.79) * s)
                    for py in range(h):
                        row_off = py * w * 3
                        in_any = (t_box[1] <= py < t_box[3]) or (f_box[1] <= py < f_box[3]) or (kind != 'orm' and face_box[1] <= py < face_box[3])
                        if not in_any:
                            assert raw[row_off:row_off + w * 3] == old_raw[row_off:row_off + w * 3], (who, kind, py, 'outside patched tiles changed')
                        else:
                            for px in range(w):
                                if _in_box(px, py, t_box) or _in_box(px, py, f_box):
                                    continue
                                if kind != 'orm' and _in_box(px, py, face_box) and not (c_x0 <= px < c_x1 and round(8 * s) <= py < round(756 * s)):
                                    continue
                                off = row_off + px * 3
                                assert raw[off:off + 3] == old_raw[off:off + 3], (who, kind, px, py, 'protected pixel changed')
            report[(target.name if target != root else 'hero') + '-' + who] = note
    (root / 'pigment.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    verify(*map(Path, sys.argv[1:]))
