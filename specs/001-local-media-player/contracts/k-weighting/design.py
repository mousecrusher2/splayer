# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "scipy"]
# ///
"""K 特性フィルターの係数を、サンプリング周波数ごとに求めて検証する。

基準は ITU-R BS.1770 が 48 kHz について定める係数の周波数特性。ほかの周波数では、同じ特性に
なる係数を数値的に求める。使い方: uv run design.py (coefficients.json を作り直す)
"""

import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares
from scipy.signal import sosfilt

SHELF_48K = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]
HIGHPASS_48K = [1.0, -2.0, 1.0, -1.99004745483398, 0.99007225036621]
RATES = [7350, 8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000,
         64000, 88200, 96000, 176400, 192000, 352800, 384000]


def power(c, f, fs):
    z = np.exp(-2j * np.pi * np.asarray(f) / fs)
    return np.abs((c[0] + c[1] * z + c[2] * z * z) / (1 + c[3] * z + c[4] * z * z)) ** 2


def response(sections, f, fs):
    return 10 * np.log10(np.prod([power(c, f, fs) for c in sections], axis=0))


def target(f):
    return response([SHELF_48K, HIGHPASS_48K], f, 48000)


def common_formula(fs):
    """広く使われている計算式。初期値と比較にだけ使う。"""
    f, g, q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    k, v = np.tan(np.pi * f / fs), 10 ** (g / 20)
    b, a = v ** 0.4996667741545416, 1 + k / q + k * k
    shelf = [(v + b * k / q + k * k) / a, 2 * (k * k - v) / a, (v - b * k / q + k * k) / a,
             2 * (k * k - 1) / a, (1 - k / q + k * k) / a]
    f, q = 38.13547087602444, 0.5003270373238773
    k = np.tan(np.pi * f / fs)
    a = 1 + k / q + k * k
    return shelf, [1.0, -2.0, 1.0, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a], a


def stable(c):
    return abs(c[4]) < 1 and abs(c[3]) < 1 + c[4]


def fit(fs):
    """高域通過の利得を 48 kHz に揃え、残りの段を最大誤差が小さくなるように合わせる。"""
    if fs == 48000:
        return [SHELF_48K, HIGHPASS_48K]
    shelf, highpass, gain = common_formula(fs)
    scale = common_formula(48000)[2] / gain
    highpass = [scale * x for x in highpass[:3]] + highpass[3:]
    top = min(24000, fs / 2) * 0.9999
    f = np.unique(np.concatenate([np.geomspace(5, top, 1500), np.linspace(20, top, 1500)]))
    goal = target(f)

    def error(x):
        return response([*x.reshape(-1, 5), highpass], f, fs) - goal

    extra = [[1, -np.cos(p), 0.25, -np.cos(p), 0.25] for p in (0.5, 2.5)] if fs <= 16000 else []
    x, weight, best = np.concatenate([shelf, *extra]), np.ones_like(f), None
    for _ in range(12):
        x = least_squares(lambda x: weight * error(x), x, max_nfev=60, xtol=1e-15, ftol=1e-15, gtol=1e-15).x
        e = np.abs(error(x))
        weight = np.maximum(weight * np.sqrt(1e-12 + e / e.max()), 1e-3 * weight.max())
        weight /= weight.max()
        if all(stable(c) for c in x.reshape(-1, 5)) and (best is None or e.max() < best[0]):
            best = (e.max(), x)
    return [list(map(float, c)) for c in best[1].reshape(-1, 5)] + [list(map(float, highpass))]


def loudness(x, fs, sections):
    y = sosfilt([[*c[:3], 1.0, *c[3:]] for c in sections], x)
    n = round(0.4 * fs)
    starts = np.floor(np.arange(0, (len(y) - n) / (0.1 * fs) + 1e-9) * 0.1 * fs + 0.5).astype(int)
    total = np.concatenate([[0.0], np.cumsum(y * y)])
    z = (total[starts + n] - total[starts]) / n
    lufs = lambda v: -0.691 + 10 * np.log10(v)
    z = z[lufs(z) > -70]
    return lufs(z[lufs(z) > lufs(z.mean()) - 10].mean())


def tones(fs, freqs, seconds=10):
    """同じ連続信号を fs で標本化したもの。周波数によらず同じラウドネスになるはずの信号。"""
    t = np.arange(round(fs * seconds)) / fs
    phase = np.random.default_rng(1).uniform(0, 2 * np.pi, len(freqs))
    return sum(np.sin(2 * np.pi * f * t + p) for f, p in zip(freqs, phase)) / (4 * len(freqs) ** 0.5)


def evaluate(fs):
    sections = fit(fs)
    top = min(24000, fs / 2) * 0.9999
    f = np.concatenate([np.geomspace(20, top, 4001), np.linspace(20, top, 4001)])
    formula = list(common_formula(fs)[:2])
    signals = [np.geomspace(30, min(20000, 0.45 * fs), 60), np.geomspace(300, 3400, 40), [2700.0]]
    reference = [loudness(tones(48000, s), 48000, [SHELF_48K, HIGHPASS_48K]) for s in signals]
    diff = lambda sec: max(abs(loudness(tones(fs, s), fs, sec) - r) for s, r in zip(signals, reference))
    ultra = response(sections, np.linspace(24000, fs / 2 * 0.9999, 2001), fs) if fs > 48000 else np.array([np.nan])
    sine = 10 ** (-23 / 20) * np.sin(2 * np.pi * 1000 * np.arange(20 * fs) / fs)
    return {
        "sampleRate": fs, "sections": sections, "stable": all(stable(c) for c in sections),
        "maxErrorDb": float(np.max(np.abs(response(sections, f, fs) - target(f)))),
        "formulaMaxErrorDb": float(np.max(np.abs(response(formula, f, fs) - target(f)))),
        "loudnessErrorLu": float(diff(sections)), "formulaLoudnessErrorLu": float(diff(formula)),
        "above24kDb": [float(ultra.min()), float(ultra.max())],
        "ebu3341Case1": float(loudness(sine, fs, sections) + 10 * np.log10(2)),
    }


if __name__ == "__main__":
    with ProcessPoolExecutor(8) as pool:
        results = list(pool.map(evaluate, RATES))
    print("rate     secs stable  resp err dB (formula)     LU err (formula)        >24k dB        EBU case1")
    for r in results:
        print(f"{r['sampleRate']:<8} {len(r['sections'])}    {r['stable']!s:<6} {r['maxErrorDb']:.1e} ({r['formulaMaxErrorDb']:.1e})"
              f"   {r['loudnessErrorLu']:.1e} ({r['formulaLoudnessErrorLu']:.1e})   {r['above24kDb'][0]:.3f}..{r['above24kDb'][1]:.3f}   {r['ebu3341Case1']:.4f}")
    assert all(r["stable"] and r["maxErrorDb"] < 1e-3 for r in results)
    out = {"source": "ITU-R BS.1770, 48 kHz coefficients", "order": ["b0", "b1", "b2", "a1", "a2"],
           "rates": {str(r["sampleRate"]): {"maxErrorDb": float(f"{r['maxErrorDb']:.1e}"), "sections": r["sections"]} for r in results}}
    Path(__file__).with_name("coefficients.json").write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
