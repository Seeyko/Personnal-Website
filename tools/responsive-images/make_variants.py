#!/usr/bin/env python3
"""Right-sized WebP variants for the images the site renders with srcset.

    python3 tools/responsive-images/make_variants.py          # missing variants only
    python3 tools/responsive-images/make_variants.py --force  # rebuild all

Reads frontend/data/{en,fr}/projects.json and things.json and writes
frontend/assets/responsive/<path-under-assets-without-ext>-<w>.webp.
The front end builds the srcset from that naming convention
(js/core/card-renderer.js, js/things.js): run this after adding an image.

Project cards: the card box is 1.60 (default theme) to 1.80 (other themes)
wide and the image is object-fit: cover, centred. Variants are cropped to
that range, centred, so they show exactly what the card shows while not
shipping pixels that are never painted (portrait phone screenshots).
Things stickers: transparent 4:3, scaled only.
Originals stay untouched (OG images, other pages).
"""
import json, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2] / 'frontend'
OUT = ROOT / 'assets' / 'responsive'
PROJECT_WIDTHS = (400, 560, 720, 1120)
THING_WIDTHS = (240, 400)
RATIO_MIN, RATIO_MAX = 1.6, 1.8  # card box w/h range across themes
FORCE = '--force' in sys.argv


def out_path(src, w):
    rel = src.split('/assets/', 1)[1].rsplit('.', 1)[0]
    return OUT / f'{rel}-{w}.webp'


def crop_to_card(im):
    w, h = im.size
    r = w / h
    if r < RATIO_MIN:
        nh = round(w / RATIO_MIN); top = (h - nh) // 2
        return im.crop((0, top, w, top + nh))
    if r > RATIO_MAX:
        nw = round(h * RATIO_MAX); left = (w - nw) // 2
        return im.crop((left, 0, left + nw, h))
    return im


def build(src, widths, crop, quality):
    path = ROOT / src.lstrip('/')
    if not path.exists():
        print('missing', src); return 0
    targets = [(w, out_path(src, w)) for w in widths]
    if not FORCE and all(p.exists() for _, p in targets):
        return 0
    im = Image.open(path)
    im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') and im.getextrema()[-1][0] < 255 else 'RGB') \
        if im.mode != 'RGB' else im
    if crop:
        im = crop_to_card(im)
    n = 0
    for w, p in targets:
        p.parent.mkdir(parents=True, exist_ok=True)
        tw = min(w, im.width)  # never upscale; the name keeps the srcset convention
        th = round(im.height * tw / im.width)
        im.resize((tw, th), Image.LANCZOS).save(p, 'WEBP', quality=quality, method=6)
        n += 1
    return n


def main():
    projects, things = set(), set()
    for lang in ('en', 'fr'):
        for p in json.loads((ROOT / f'data/{lang}/projects.json').read_text()):
            projects.update(i for i in p.get('images') or [] if i.startswith('/assets/'))
            for imgs in (p.get('themeImages') or {}).values():
                projects.update(i for i in imgs if i.startswith('/assets/'))
        for it in json.loads((ROOT / f'data/{lang}/things.json').read_text()).get('items', []):
            if (it.get('image') or '').startswith('/assets/'):
                things.add(it['image'])
    n = sum(build(s, PROJECT_WIDTHS, True, 78) for s in sorted(projects))
    n += sum(build(s, THING_WIDTHS, False, 80) for s in sorted(things))
    print(f'{n} variants written ({len(projects)} project images, {len(things)} things)')


if __name__ == '__main__':
    main()
