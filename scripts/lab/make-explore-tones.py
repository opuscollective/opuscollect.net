"""The colour each example picture lends the page: the average of its most coloured third, held to one depth. Filed by its alt text."""
import colorsys, glob, json, os, re
import numpy as np
from PIL import Image
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); out = {}
for data, folder in (('explore-pieces.ts', 'round2'), ('explore-3.ts', 'round3')):
    for n, alt in re.findall(r"shot\('([\w]+)', '([^']+)'\)", open(R + '/src/data/lab/' + data).read()):
        x = np.asarray(Image.open(R + '/src/assets/lab/explore/%s/%s.webp' % (folder, n)).convert('RGB').resize((40, 40)), float).reshape(-1, 3); s = x.max(1) - x.min(1); c = x[np.argsort(s)[-530:]].mean(0) / 255
        h, l, q = colorsys.rgb_to_hls(*c); c = colorsys.hls_to_rgb(h, .42, min(q, .62) if q > .1 else q * .5); out[alt] = '#%02x%02x%02x' % tuple(int(v * 255) for v in c)
json.dump(out, open(R + '/src/data/lab/explore-3-tones.json', 'w'), ensure_ascii=False, indent=0)
print(len(out))
