"""
Sample audio for the second round of Explore (/lab/explore?x=d|e|f). The instruments are make-sound-samples.py's own;
only the pieces are new. Synthesised, so nobody's rights are attached, and labelled Example on the page. Writes MP3s and
160 peaks for each, measured from the same samples, as a Sound on Opus stores them.
Run: python3 scripts/lab/make-explore-samples.py   (needs numpy and ffmpeg)
"""
import json, os, subprocess, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
source = open(os.path.join(HERE, 'make-sound-samples.py')).read()
g = {'__file__': os.path.join(HERE, 'make-sound-samples.py')}
exec(source[:source.index('tracks = {')], g)  # the instruments, without writing the other playground's files
SR, song, finish, put, kick, snare, hat, keys, pad, N, F, G = (g[k] for k in ('SR', 'song', 'finish', 'put', 'kick', 'snare', 'hat', 'keys', 'pad', 'N', 'F', 'G'))
OUT = os.path.join(HERE, '..', '..', 'src', 'assets', 'lab', 'explore', 'audio')

def drums(bpm=92, bars=8):
    beat = 60 / bpm; x = np.zeros(int((bars * 4 * beat + 0.6) * SR))
    for b in range(bars):
        t = b * 4 * beat
        for s in ((0, 1.75, 2.5) if b % 2 else (0, 2.25)): put(x, t + s * beat, kick(), 0.95)
        for s in (1, 3): put(x, t + s * beat, snare(), 0.55)
        if b % 4 == 3:
            for s in (3.25, 3.5, 3.75): put(x, t + s * beat, snare(), 0.3)
        if b != 4:
            for e in range(16): put(x, t + (e + (0.22 if e % 2 else 0)) * beat / 4, hat(e == 10), 0.9 if e % 4 == 0 else 0.45)
    return x

def memo():
    """One hand on the piano, stopping to think: a voice memo, not a performance."""
    x = np.zeros(int(23 * SR))
    for at, n, v in ((0.4, 'A3', .5), (1.2, 'C4', .6), (2.1, 'E4', .8), (3.6, 'D4', .5), (4.3, 'C4', .4), (7.2, 'A3', .5), (8.0, 'C4', .6), (8.9, 'F4', .9), (10.4, 'E4', .6), (11.1, 'C4', .5), (14.6, 'G3', .5), (15.3, 'B3', .6), (16.0, 'D4', .7), (16.8, 'G4', .9), (18.2, 'E4', .5), (19.6, 'C4', .4)):
        put(x, at, keys(N(n), 2.6, 0.7), 0.3 * v)
    return x

def swell():
    x = np.zeros(int(31 * SR))
    for at, d, ns in ((0, 9, ('D2', 'A2', 'F3')), (6.5, 9, ('F2', 'C3', 'A3', 'E4')), (13.5, 9, ('A2', 'E3', 'C4', 'G4')), (20.5, 10, ('D2', 'A3', 'F4', 'C5'))):
        for n in ns: put(x, at, pad(N(n), d, 3.0), 0.3)
    return x

tracks = {
    'kitdrums': finish(drums()), 'memo': finish(memo(), fade=2.0), 'swell': finish(swell(), fade=5.0),
    'house': finish(song(124, [F[1], F[3], F[0], F[2]], 12, [2, 2, 3, 3, 4, 4, 1, 2, 4, 4, 4, 3], bright=1.3, tail=1.5), fade=1.5),
    'snippet': finish(song(88, [G[1], G[0], G[2], G[3]], 5, [3, 4, 4, 1, 4], swing=0.2, bright=1.1, tail=1.0), fade=1.0),
}
os.makedirs(OUT, exist_ok=True); meta = {}
for name, x in tracks.items():
    wav = os.path.join('/tmp', name + '.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '64k', os.path.join(OUT, name + '.mp3')], check=True)
    edges = np.linspace(0, len(x), 161).astype(int); r = np.array([np.sqrt(np.mean(x[a:b] ** 2)) for a, b in zip(edges, edges[1:])])
    meta[name] = {'ms': round(len(x) / SR * 1000), 'peaks': [int(v) for v in np.round(r / r.max() * 100)]}
json.dump(meta, open(os.path.join(OUT, 'peaks.json'), 'w'))
