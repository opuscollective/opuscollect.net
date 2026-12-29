"""
Pictures for Explore's third round, stored the way members' pictures really arrive: a few good ones, and many that are not
(a phone held up at a gig, a room with one lamp, a screenshot, a crooked selfie, a file somebody sent twice).
Run after make-explore-graphics.mjs, with the photographs of SOURCES.md in /tmp/w/u. Needs Pillow and numpy.
"""
import glob, os
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'lab', 'explore', 'round3')
rng = np.random.default_rng(4)
U = lambda k: Image.open(glob.glob('/tmp/w/u/%s*' % k)[0]).convert('RGB')
G = lambda k: Image.open('/tmp/w/g/%s.png' % k).convert('RGB')
def crop(im, r, cx=.5, cy=.5):
    w, h = im.size; W, H = (w, w / r) if w / h < r else (h * r, h); x, y = (w - W) * cx, (h - H) * cy
    return im.crop((int(x), int(y), int(x + W), int(y + H)))
def noise(im, a): x = np.asarray(im, float); return Image.fromarray(np.clip(x + rng.normal(0, a, x.shape[:2])[..., None] + rng.normal(0, a * .6, x.shape), 0, 255).astype('uint8'))
def shake(im, n, dy=0): x = np.asarray(im, float); return Image.fromarray(np.mean([np.roll(np.roll(x, i, 1), int(i * dy), 0) for i in range(n)], 0).astype('uint8')).crop((n, n, im.width - n, im.height - n))
def warm(im, r=1.12, b=.8): x = np.asarray(im, float); return Image.fromarray(np.clip(x * [r, 1, b], 0, 255).astype('uint8'))
def again(im, q=18):
    im.save('/tmp/w/t.jpg', quality=q); return Image.open('/tmp/w/t.jpg').convert('RGB')
def lamp(im):
    w, h = im.size; y, x = np.mgrid[0:h, 0:w]; l = 1.12 - .62 * np.hypot((x - w * .3) / w, (y - h * .25) / h); a = np.clip(np.asarray(im, float) * l[..., None] * [1.05, .98, .84], 0, 255); return Image.fromarray(a.astype('uint8'))
def put(n, im, w):
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS) if im.width > w else im; im.save(os.path.join(OUT, n + '.webp'), quality=80, method=6); print(n, im.size)
B = ImageEnhance.Brightness; C = ImageEnhance.Contrast
put('dance', U('1518834107812'), 1000)
put('street', again(noise(shake(crop(U('1535525153412'), .75, .52), 14, .2).resize((480, 640)), 16), 30), 480)
put('yellow2', U('1547153760'), 900)
put('paint', U('1541961017774'), 1000)
put('mural', U('1547891654'), 1500)
put('brushes', crop(U('1460661419201'), .8), 640)
put('cut', U('1452860606245'), 1000)
put('rail', U('1558769132'), 900)
put('phone_gig', again(noise(shake(crop(U('1522158637959'), .5625, .8).resize((360, 640)), 6, .5), 14), 22), 360)
put('above', again(crop(U('1504609813442'), 1).resize((420, 420)), 25), 420)
put('hand', lamp(crop(U('1455390582262'), .8, .4)), 700)
put('onelamp', noise(B(U('1514320291840')).enhance(.72), 9), 1300)
put('mic', noise(warm(crop(U('1516280440614'), .8, .55), .95, 1.05), 12), 620)
put('slate', U('1485846234645'), 1000)
put('bed', warm(crop(U('1545239351'), .75, .5, .8)), 520)
selfie = crop(U('1487412720507').rotate(9, Image.BICUBIC, expand=False).crop((420, 150, 1120, 900)), .8, .4); put('selfie', again(B(C(selfie).enhance(.8)).enhance(1.28).resize((420, 525)), 30), 420)
put('traffic', noise(shake(crop(U('1493238792000'), .8, .3), 26), 10), 540)
for n, w in (('notesapp', 780), ('daw', 1200), ('flyer', 800), ('type', 1000), ('poster', 1000), ('plot', 1100), ('paths', 900), ('print', 900), ('figures', 1000), ('marks', 800)): put(n, G(n), w)
b = G('board').rotate(-2.5, Image.BICUBIC, fillcolor=(96, 70, 48)); put('board', again(noise(lamp(b), 5), 55), 1100)
