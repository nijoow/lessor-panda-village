"""Build side-by-side v9.1 vs v9.2 visual comparison sheets using pure PIL."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont


def load_font(size):
  for candidate in (
    '/System/Library/Fonts/AppleSDGothicNeo.ttc',
    '/System/Library/Fonts/Supplemental/AppleGothic.ttf',
  ):
    if Path(candidate).exists():
      return ImageFont.truetype(candidate, size)
  return ImageFont.load_default()


def make_board(before_dir, after_dir, rows, out_path, title):
  sample = Image.open(before_dir / f'{rows[0][0]}-{rows[0][1]}.png')
  w, h = sample.size
  pad = 16
  header = 46
  label_h = 30
  title_font = load_font(20)
  label_font = load_font(16)
  pairs_per_row = 2
  total_w = pad + pairs_per_row * (2 * w + pad * 2)
  row_count = (len(rows) + pairs_per_row - 1) // pairs_per_row
  total_h = header + row_count * (h + label_h + pad) + pad
  canvas = Image.new('RGB', (total_w, total_h), (238, 236, 230))
  draw = ImageDraw.Draw(canvas)
  draw.text((pad, 12), title, fill=(40, 36, 32), font=title_font)

  for idx, (who, tag, caption) in enumerate(rows):
    r = idx // pairs_per_row
    c = idx % pairs_per_row
    x0 = pad + c * (2 * w + pad * 2)
    y0 = header + r * (h + label_h + pad)
    im_before = Image.open(before_dir / f'{who}-{tag}.png').convert('RGB')
    im_after = Image.open(after_dir / f'{who}-{tag}.png').convert('RGB')
    draw.text((x0 + 6, y0 + 5), f'{caption} | v9.1 (기존)', fill=(95, 88, 78), font=label_font)
    draw.text((x0 + w + 12, y0 + 5), f'{caption} | v9.2 (개선)', fill=(28, 92, 54), font=label_font)
    canvas.paste(im_before, (x0, y0 + label_h))
    canvas.paste(im_after, (x0 + w + 6, y0 + label_h))

  out_path.parent.mkdir(parents=True, exist_ok=True)
  canvas.save(out_path, quality=93)


def main():
  before_dir, after_dir, preview_dir = map(Path, sys.argv[1:4])
  make_board(
    before_dir, after_dir,
    [
      ('Repa', 'shoulder-0', 'Repa 정면 0°'),
      ('Remi', 'shoulder-0', 'Remi 정면 0°'),
      ('Repa', 'shoulder-32', 'Repa 사선 32°'),
      ('Remi', 'shoulder-32', 'Remi 사선 32°'),
    ],
    preview_dir / 'v91-vs-v92-shoulders.jpg',
    'Stride v9.1 vs v9.2 — 어깨 본 중심 재결합 및 앞 겨드랑이 V-주름 완화',
  )
  make_board(
    before_dir, after_dir,
    [
      ('Repa', 'shoulder-90', 'Repa 측면 90°'),
      ('Remi', 'shoulder-90', 'Remi 측면 90°'),
      ('Repa', 'shoulder-150', 'Repa 후면사선 150°'),
      ('Remi', 'shoulder-150', 'Remi 후면사선 150°'),
    ],
    preview_dir / 'v91-vs-v92-pads-rear.jpg',
    'Stride v9.1 vs v9.2 — 대기 측면·후면 분홍 손바닥 패드 노출 감소 및 볼 하단 결 정돈',
  )
  make_board(
    before_dir, after_dir,
    [
      ('Repa', 'Walk', 'Repa 걷기'),
      ('Remi', 'Walk', 'Remi 걷기'),
      ('Repa', 'Run', 'Repa 달리기'),
      ('Remi', 'Run', 'Remi 달리기'),
      ('Repa', 'Wave', 'Repa 인사'),
      ('Remi', 'Wave', 'Remi 인사'),
    ],
    preview_dir / 'v91-vs-v92-motion.jpg',
    'Stride v9.1 vs v9.2 — 보행/달리기 꼬리 뿌리 안착, 어깨 폭 유지, 인사 손 위치·레미 눈뜸 개선',
  )


if __name__ == '__main__':
  main()
