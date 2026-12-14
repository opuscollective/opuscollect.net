#!/usr/bin/env python3
"""Abstract test artwork for the QA profile fixtures -> /tmp/qa-img (covers 1400x1400, portraits, gallery of mixed shapes)."""
import math, random, os, sys
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/qa-img'
os.makedirs(OUT, exist_ok=True)

def hsl(h, s, l):
    import colorsys
    r, g, b = colorsys.hls_to_rgb((h % 360) / 360, l, s)
    return (int(r * 255), int(g * 255), int(b * 255))

def gradient(w, h, c1, c2, angle):
    base = Image.new('RGB', (w, h))
    px = base.load()
    ca, sa = math.cos(angle), math.sin(angle)
    span = abs(w * ca) + abs(h * sa)
    for y in range(h):
        for x in range(w):
            t = ((x - w / 2) * ca + (y - h / 2) * sa) / span + 0.5
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))
    return base

def art(w, h, seed, scale=4):
    rnd = random.Random(seed)
    sw, sh = w // scale, h // scale
    h1 = rnd.uniform(0, 360)
    img = gradient(sw, sh, hsl(h1, .6, .22), hsl(h1 + rnd.uniform(40, 140), .65, .55), rnd.uniform(0, math.pi))
    d = ImageDraw.Draw(img, 'RGBA')
    for _ in range(rnd.randint(4, 9)):
        c = hsl(h1 + rnd.uniform(-60, 200), rnd.uniform(.4, .8), rnd.uniform(.3, .75)) + (rnd.randint(60, 170),)
        x, y, r = rnd.uniform(0, sw), rnd.uniform(0, sh), rnd.uniform(.08, .4) * min(sw, sh)
        k = rnd.choice(['circle', 'ring', 'bar', 'tri'])
        if k == 'circle': d.ellipse([x - r, y - r, x + r, y + r], fill=c)
        elif k == 'ring': d.ellipse([x - r, y - r, x + r, y + r], outline=c, width=max(2, int(r / 6)))
        elif k == 'bar': d.rectangle([x - r, y - r / 3, x + r, y + r / 3], fill=c)
        else: d.polygon([(x, y - r), (x + r, y + r), (x - r, y + r)], fill=c)
    img = img.filter(ImageFilter.GaussianBlur(1.2)).resize((w, h), Image.LANCZOS)
    return img

def save(img, name, q=82):
    img.save(os.path.join(OUT, name), 'JPEG', quality=q, optimize=True)

# 24 covers
for i in range(24):
    save(art(1400, 1400, 1000 + i), f'cover-{i:02d}.jpg')

# portraits 1200x1500 (4:5): soft abstract silhouettes
def portrait(seed):
    rnd = random.Random(seed)
    w, h = 1200, 1500
    h1 = rnd.uniform(0, 360)
    bg = gradient(w // 4, h // 4, hsl(h1, .35, .18), hsl(h1 + 50, .45, .5), rnd.uniform(1, 2)).resize((w, h))
    layer = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    sil = hsl(h1 + 20, .3, .1) + (235,)
    cx = w * rnd.uniform(.42, .58)
    d.ellipse([cx - 190, 330, cx + 190, 770], fill=sil)           # head
    d.rounded_rectangle([cx - 80, 700, cx + 80, 900], 40, fill=sil)  # neck
    d.ellipse([cx - 520, 840, cx + 520, 2100], fill=sil)           # shoulders
    layer = layer.filter(ImageFilter.GaussianBlur(14))
    bg = bg.convert('RGBA'); bg.alpha_composite(layer)
    return bg.convert('RGB')
for i in range(13):
    save(portrait(2000 + i), f'portrait-{i:02d}.jpg')

# gallery, mixed shapes
shapes = {'32': (1500, 1000), '23': (1000, 1500), '11': (1200, 1200), '169': (1600, 900)}
for i, s in enumerate(['32', '23', '11', '169', '32', '23']):
    w, h = shapes[s]
    save(art(w, h, 3000 + i, 3), f'gallery-{i}-{s}.jpg')
print('images ok', len(os.listdir(OUT)))
