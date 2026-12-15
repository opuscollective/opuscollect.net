"""
Sample audio for the audio player playground (/lab/player). Synthesised here so the playground has real audio with
no rights attached; it is labelled as sample audio on the page. Writes MP3s and the peaks measured from the same
samples (the model production uses: peaks are measured once, at upload, and stored with the file).
Run: python3 scripts/lab/make-sound-samples.py   (needs numpy and ffmpeg)
"""
import base64, json, os, subprocess, sys, wave
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'lab', 'audio')
rng = np.random.default_rng(14)
N = lambda name: 440.0 * 2 ** ((('C C#D D#E F F#G G#A A#B '.index(name[:-1].ljust(2)) // 2) + 12 * (int(name[-1]) - 4) - 9) / 12)

def env(n, a, d):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)

def keys(f, dur, bright=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) + 0.42 * bright * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.5) + 0.2 * bright * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t / 0.22)
    s += 0.25 * np.sin(2 * np.pi * 7 * f * t) * np.exp(-t / 0.03)  # the hammer
    return s * env(n, 0.004, dur * 0.42) * (1 + 0.08 * np.sin(2 * np.pi * 4.6 * t))

def pad(f, dur, a=1.6):
    n = int(dur * SR); t = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * f * d * t + p) for d, p in ((1, 0), (1.004, 1), (0.997, 2), (2.002, 3)))
    e = np.minimum(1, t / a) * np.minimum(1, (dur - t) / (dur * 0.45))
    return s * e * 0.25 * (1 + 0.15 * np.sin(2 * np.pi * 0.31 * t))

def bass(f, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    return np.tanh(2.2 * np.sin(2 * np.pi * f * t)) * env(n, 0.006, dur * 0.6)

def kick():
    n = int(0.32 * SR); t = np.arange(n) / SR
    return np.sin(2 * np.pi * (46 * t + 9 * (1 - np.exp(-t * 38)))) * np.exp(-t / 0.11)

def snare():
    n = int(0.22 * SR); t = np.arange(n) / SR
    noise = rng.standard_normal(n); noise = noise - np.concatenate(([0], noise[:-1])) * 0.6
    return (noise * 0.55 * np.exp(-t / 0.055) + 0.5 * np.sin(2 * np.pi * 188 * t) * np.exp(-t / 0.04))

def hat(long=False):
    n = int((0.16 if long else 0.05) * SR); t = np.arange(n) / SR
    noise = rng.standard_normal(n); noise = np.diff(noise, prepend=0); noise = np.diff(noise, prepend=0)
    return noise * 0.16 * np.exp(-t / (0.05 if long else 0.012))

def put(buf, at, s, gain=1.0):
    i = int(at * SR)
    if i >= len(buf): return
    s = s[: len(buf) - i]; buf[i:i + len(s)] += s * gain

def echo(x, time, fb, mix):
    d = int(time * SR); y = x.copy(); tap = x
    for k in range(1, 6):
        tap = np.concatenate((np.zeros(d), tap[:-d])) * fb
        y += tap * mix
    return y

def song(bpm, chords, bars, plan, swing=0.0, bright=1.0, tail=2.5):
    beat = 60 / bpm; bar = beat * 4
    total = bars * bar + tail
    k = np.zeros(int(total * SR)); dr = np.zeros_like(k); bs = np.zeros_like(k)
    for b in range(bars):
        lvl = plan[b]  # 0 silence, 1 keys, 2 keys + hats, 3 full, 4 full and louder
        ch = chords[b % len(chords)]; t0 = b * bar
        if lvl >= 1:
            for step, vel in ((0, 1.0), (1.5, 0.55), (2.5, 0.7), (3.5, 0.4)):
                for j, note in enumerate(ch[1:]):
                    put(k, t0 + step * beat + j * 0.012, keys(N(note), beat * 1.9, bright), 0.19 * vel * (0.75 if lvl == 1 else 1))
        if lvl >= 2:
            for e in range(8):
                put(dr, t0 + e * beat / 2 + (swing * beat / 2 if e % 2 else 0), hat(e == 7), 0.9 if e % 2 == 0 else 0.55)
        if lvl >= 3:
            for step in ((0, 2.5) if bpm < 100 else (0, 1, 2, 3)): put(dr, t0 + step * beat, kick(), 0.95)
            for step in (1, 3): put(dr, t0 + step * beat, snare(), 0.5 if bpm < 100 else 0.36)
            for step, ln in ((0, 1.4), (1.5, 0.5), (2.5, 1.2)): put(bs, t0 + step * beat, bass(N(ch[0]), beat * ln), 0.42)
    k = echo(k, beat * 0.75, 0.45, 0.32)
    duck = np.ones_like(k)  # the kick pushes the keys down a little, like a compressor would
    mix = k * 0.9 + bs + dr
    gain = np.repeat(np.array([{0: 0.0, 1: 0.7, 2: 0.82, 3: 0.95, 4: 1.0}[p] for p in plan] + [0.7]), int(bar * SR))[: len(mix)]
    gain = np.pad(gain, (0, len(mix) - len(gain)), constant_values=0.7)
    sm = int(0.4 * SR); gain = np.convolve(gain, np.ones(sm) / sm, mode='same')
    return mix * gain * duck

def ambient():
    total = 40.0; x = np.zeros(int(total * SR))
    phrases = [(0.0, 8.5, ('A2', 'E3', 'C4', 'G4')), (10.2, 8.0, ('F2', 'C3', 'A3', 'E4')), (19.8, 8.5, ('D2', 'A2', 'F3', 'C4', 'E4')), (29.6, 8.0, ('E2', 'B2', 'G3', 'D4'))]
    for at, dur, notes in phrases:
        for n in notes: put(x, at, pad(N(n), dur), 0.3)
    bells = [(2.4, 'E5'), (4.1, 'G5'), (6.0, 'C5'), (12.6, 'A5'), (14.0, 'E5'), (16.9, 'C6'), (22.0, 'F5'), (23.2, 'A5'), (25.9, 'E5'), (31.5, 'D5'), (33.0, 'G5'), (35.2, 'B4')]
    b = np.zeros_like(x)
    for at, n in bells: put(b, at, keys(N(n), 3.2, 1.6), 0.22)
    return x + echo(b, 0.42, 0.55, 0.5)

def loop(bpm=100, bars=2):
    beat = 60 / bpm; total = bars * 4 * beat; x = np.zeros(int(total * SR))
    for b in range(bars):
        t0 = b * 4 * beat
        for s in (0, 1.5, 2.5): put(x, t0 + s * beat, kick(), 0.95)
        for s in (1, 3): put(x, t0 + s * beat, snare(), 0.5)
        for e in range(16): put(x, t0 + e * beat / 4, hat(e == 14), 0.8 if e % 4 == 0 else 0.4)
        for s, n in ((0, 'D2'), (0.75, 'D2'), (1.5, 'F2'), (2.5, 'C2'), (3.25, 'A1')): put(x, t0 + s * beat, bass(N(n), beat * 0.6), 0.5)
        for s, n in ((0.5, 'A4'), (2, 'F4'), (3.5, 'C5')): put(x, t0 + s * beat, keys(N(n), beat * 0.9, 1.4), 0.18)
    return x

def finish(x, fade=0.0):
    x = x - np.mean(x)
    if fade: n = int(fade * SR); x[-n:] *= np.linspace(1, 0, n) ** 2
    x = np.tanh(x * 1.15 / np.max(np.abs(x)) * 1.6) / np.tanh(1.6)
    return x * 0.92

def peaks(x, n=2000):
    """Per bucket: the highest sample, the lowest sample and the RMS, each 0..255. The same measure the browser makes."""
    edges = np.linspace(0, len(x), n + 1).astype(int); out = np.zeros((n, 3), dtype=np.uint8)
    for i in range(n):
        seg = x[edges[i]:max(edges[i] + 1, edges[i + 1])]
        out[i] = (round(max(0, seg.max()) * 255), round(max(0, -seg.min()) * 255), round(min(1, float(np.sqrt(np.mean(seg ** 2)))) * 255))
    return base64.b64encode(out.tobytes()).decode()

F = [('F2', 'A3', 'C4', 'E4'), ('E2', 'G3', 'B3', 'D4'), ('D2', 'F3', 'A3', 'C4', 'E4'), ('C2', 'G3', 'B3', 'E4')]
G = [('A2', 'C4', 'E4', 'G4'), ('F2', 'A3', 'C4', 'E4'), ('C2', 'G3', 'C4', 'E4'), ('G2', 'B3', 'D4', 'F#4')]
tracks = {
    'scenic': finish(song(84, F, 16, [1, 1, 2, 2, 3, 3, 4, 4, 1, 2, 4, 4, 4, 3, 1, 1], swing=0.18), fade=3.0),
    'bright': finish(song(118, G, 16, [2, 2, 3, 3, 4, 4, 4, 4, 1, 1, 2, 3, 4, 4, 4, 2], bright=1.5, tail=1.5), fade=1.5),
    'night': finish(ambient(), fade=4.0),
    'drive': finish(song(104, G[::-1], 12, [3, 3, 4, 4, 2, 1, 3, 4, 4, 4, 3, 2], swing=0.1, bright=1.2, tail=2.0), fade=2.0),
    'low': finish(song(64, [F[2], F[0], F[3], F[1]], 8, [1, 2, 3, 3, 1, 3, 4, 1], swing=0.22, bright=0.9, tail=3.0), fade=3.5),
    'sketch': finish(song(72, F[::-1], 8, [1, 1, 1, 0, 1, 1, 1, 1], bright=0.7, tail=3.0), fade=3.0),
    'loop': finish(loop()),
}
meta = {}
for name, x in tracks.items():
    wav = os.path.join('/tmp', name + '.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '64k', os.path.join(OUT, name + '.mp3')], check=True)
    meta[name] = {'duration': round(len(x) / SR, 3), 'peaks': peaks(x)}
    print(name, meta[name]['duration'], file=sys.stderr)
json.dump(meta, open(os.path.join(OUT, 'peaks.json'), 'w'))
