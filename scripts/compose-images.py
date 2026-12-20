"""Builds docs/before-after.png and docs/demo.gif from the screenshots.
Run after `npm run screenshots`: python3 scripts/compose-images.py (needs Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

docs = Path(__file__).resolve().parent.parent / 'docs'
font_path = '/usr/share/fonts/opentype/inter/Inter-SemiBold.otf'
try:
    F = ImageFont.truetype(font_path, 40)
except OSError:
    F = ImageFont.load_default(40)

before = Image.open(docs / 'before.png').convert('RGB')
after = Image.open(docs / 'after.png').convert('RGB')
popup = Image.open(docs / 'popup.png').convert('RGB')
W, H = before.size


def labelled(img, label, color):
    bar = 90
    out = Image.new('RGB', (W, H + bar), '#ffffff')
    d = ImageDraw.Draw(out)
    d.rectangle([0, 0, W, bar], fill=color)
    d.text((40, bar // 2), label, font=F, fill='#ffffff', anchor='lm')
    out.paste(img, (0, bar))
    return out


def with_popup(img):
    img = img.copy()
    pw = 560
    ph = int(popup.height * pw / popup.width)
    p = popup.resize((pw, ph), Image.LANCZOS)
    x, y = W - pw - 50, 40
    shadow = Image.new('RGBA', (pw + 80, ph + 80), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([40, 40, 40 + pw, 40 + ph], 16, fill=(0, 0, 0, 110))
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    img.paste(shadow, (x - 40, y - 30), shadow)
    mask = Image.new('L', (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, pw, ph], 16, fill=255)
    img.paste(p, (x, y), mask)
    ImageDraw.Draw(img).rounded_rectangle([x, y, x + pw, y + ph], 16, outline='#d0d0d0', width=2)
    return img


f1 = labelled(before, 'Without NOPExtension', '#6b6b6b')
f2 = labelled(with_popup(after), 'With NOPExtension: pop-up rejected automatically', '#1f7a4d')

gap = 40
sbs = Image.new('RGB', (W * 2 + gap, f1.height), '#ffffff')
sbs.paste(f1, (0, 0))
sbs.paste(f2, (W + gap, 0))
sbs.resize((sbs.width // 2, sbs.height // 2), Image.LANCZOS).save(docs / 'before-after.png', optimize=True)

g1 = f1.resize((W // 2, f1.height // 2), Image.LANCZOS)
g2 = f2.resize((W // 2, f2.height // 2), Image.LANCZOS)
frames = [g1] + [Image.blend(g1, g2, a / 6) for a in range(1, 6)] + [g2]
durations = [2200] + [80] * 5 + [3200]
pal = [f.convert('P', palette=Image.ADAPTIVE, colors=200) for f in frames]
pal[0].save(docs / 'demo.gif', save_all=True, append_images=pal[1:], duration=durations, loop=0, optimize=True)
print('Wrote docs/before-after.png and docs/demo.gif')
