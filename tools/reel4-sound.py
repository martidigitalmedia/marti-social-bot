"""Cinematic music, effects and voice for tools/reel4.mjs, made from scratch with numpy (no samples, no licences).
  python tools/reel4-sound.py <work dir with events.json and cut-N.wav>   ->  mix.wav
events.json: total, cuts, hits, bubbles, pops, lines, chat (music drops out), hush (near silence), drop (everything lands), slice, ding"""
import json, sys
from pathlib import Path
import numpy as np, soundfile as sf
D = Path(sys.argv[1]); E = json.loads((D / "events.json").read_text()); SR = 48000
N = int(E["total"] * SR); rng = np.random.default_rng(11); mus, fx, vo = np.zeros(N), np.zeros(N), np.zeros(N)
T = lambda d: np.arange(int(d * SR)) / SR
def put(b, t, x, g=1.0):
    i = max(0, int(t * SR)); n = min(len(x), N - i)
    if n > 0: b[i:i + n] += g * x[:n]
def lp(x, fc):   # smooth low-pass in the frequency domain
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); return np.fft.irfft(X / (1 + (f / fc) ** 4), len(x))
nz = lambda d: rng.standard_normal(int(d * SR)); hp = lambda x, fc: x - lp(x, fc)
t = T(.4); kick = np.sin(2 * np.pi * (44 * t + 10 * (1 - np.exp(-30 * t)))) * np.exp(-7 * t) + .12 * hp(nz(.4), 2500) * np.exp(-180 * t)
t = T(.2); clap = hp(nz(.2), 1200) * (np.exp(-26 * t) + .6 * np.exp(-160 * np.abs(t - .012))) * .3
t = T(.06); hat = hp(nz(.06), 7000) * np.exp(-75 * t) * .3
t = T(2.6); impact = np.sin(2 * np.pi * (33 * t + 12 * (1 - np.exp(-9 * t)))) * np.exp(-1.9 * t) + .5 * lp(nz(2.6), 420) * np.exp(-5 * t) + .1 * hp(nz(2.6), 3000) * np.exp(-9 * t)
t = T(.7); hit = np.sin(2 * np.pi * (40 * t + 7 * (1 - np.exp(-20 * t)))) * np.exp(-6 * t) + .3 * lp(nz(.7), 900) * np.exp(-24 * t)
t = T(.45); whoosh = lp(hp(nz(.45), 350), 3800) * np.sin(np.pi * t / .45) ** 2 * .7
t = T(.1); pop = np.sin(2 * np.pi * (480 * t + 2400 * t * t)) * np.exp(-32 * t)
t = T(.05); tock = np.sin(2 * np.pi * 1500 * t) * np.exp(-110 * t)
t = T(1.2); ding = sum(a * np.sin(2 * np.pi * f * t) for f, a in ((1174.7, 1), (1760, .6), (2349.3, .3))) * np.exp(-4 * t)
t = T(.18); msg = (np.sin(2 * np.pi * 392 * t) + .5 * np.sin(2 * np.pi * 587 * t)) * np.exp(-22 * t)
t = T(.35); slash = hp(nz(.35), 2600) * np.exp(-14 * t) * np.minimum(1, t * 90) * .5
def pad(fs, d):
    x = T(d); y = sum(np.sin(2 * np.pi * f * (1 + e) * x + p) / (1 + k * .4) for k, f in enumerate(fs) for e, p in ((-.0025, 0), (.0025, 1.3)))
    return y * np.minimum(1, x / .35) * np.minimum(1, (d - x) / .5) / len(fs)
def bass(f, d): x = T(d); return np.tanh(1.7 * np.sin(2 * np.pi * f * x)) * np.minimum(1, x * 200) * np.exp(-3 * x)
def pluck(f): x = T(.6); return sum(np.sin(2 * np.pi * f * k * x) / k ** 1.7 for k in (1, 2, 3, 4)) * np.exp(-6 * x)
beat, chat, hush, drop, end = 60 / 112, E["chat"], E["hush"], E["drop"], E["total"]
x = 0.0   # hook: low pulse under the voice
while x < chat - .2: put(mus, x, kick, .7); put(mus, x, bass(55, beat), .3); put(mus, x + beat / 2, hat, .6); x += beat
put(mus, 0, pad((110, 164.8, 220), chat + .3), .16)
x = chat + .15   # pain: only a clock and a low drone
while x < hush - .1: put(fx, x, tock, .22); x += .5
put(mus, chat, pad((55, 58.3, 110), hush - chat + .2), .22)
r = T(.85); put(mus, hush - .85, hp(nz(.85), 900) * .16 * (r / .85) ** 3)
put(mus, drop, impact, 1.0)   # the founder's reveal
CH = [(55, (220, 261.6, 329.6)), (43.65, (220, 261.6, 349.2)), (65.41, (196, 261.6, 329.6)), (49, (196, 246.9, 293.7))]
reveal = E["cuts"][4]; x, i = drop, 0
while x < end - .35:
    root, tri = CH[(i // 4) % 4]
    if i % 4 == 0: put(mus, x, pad(tuple(f * 2 for f in tri) + (root * 2,), min(beat * 4 + .4, end - x)), .2)
    if x >= drop + beat * 4 - .01:   # the beat enters after the reveal has breathed
        put(mus, x, kick, 1.0); put(mus, x, bass(root, beat * .5), .36); put(mus, x + beat / 2, bass(root * 2, beat * .4), .2)
        for j, g in ((.25, .4), (.5, 1), (.75, .5)): put(mus, x + beat * j, hat, g)
        if i % 2: put(mus, x, clap, 1)
    for j in range(2): put(mus, x + j * beat / 2, pluck(tri[(i * 2 + j) % 3] * 2), .1)
    x += beat; i += 1
for h in E["hits"]: put(fx, h, hit, .55)
for c in E["cuts"][1:]:
    if abs(c - drop) > .1: put(fx, c - .24, whoosh, .6)
for b in E["bubbles"]: put(fx, b, msg, .45)
for p in E["pops"]: put(fx, p, pop, .28)
put(fx, E["slice"], slash, .7); put(fx, E["ding"], ding, .22); put(fx, E["ding"], pop, .3)
for k, s in enumerate(E["lines"]):
    a, _ = sf.read(D / f"cut-{k}.wav"); a = a if a.ndim == 1 else a.mean(1); put(vo, s, a / max(1e-6, np.abs(a).max()), .8)
w = 2400; env = np.convolve(np.abs(vo), np.ones(w) / w, "same"); env = np.clip(env / (env.max() * .35), 0, 1)
mus *= .62 * (1 - .6 * env); fx *= 1 - .35 * env
f = int(.6 * SR); mus[-f:] *= np.linspace(1, 0, f)
rv = np.zeros(N); src = fx + .35 * mus   # a small room, so the effects sit in one space
for d, g in ((.031, .28), (.047, .22), (.071, .17), (.103, .12), (.149, .08)): k = int(d * SR); rv[k:] += g * src[:-k]
m = np.tanh(1.05 * (vo + .8 * mus + .8 * fx)) * .9; side = np.concatenate([np.zeros(576), (mus + fx)[:-576]]) * .11
sf.write(D / "mix.wav", np.clip(np.stack([m + side + .3 * rv, m - side + .22 * rv], 1), -.98, .98), SR)
