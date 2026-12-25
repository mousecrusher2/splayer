# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""K 特性フィルターの係数を、ITU-R BS.1770 の 48 kHz の係数から閉じた式で求める。

    python design.py          coefficients.json を作り直す
    python design.py --check  作り直した結果が coefficients.json と完全に一致するか調べる

標準ライブラリの decimal だけを使う。decimal の四則演算、平方根、対数は結果が仕様で一意に決まるため、
OS、CPU、Python の版によらず同じ結果になる。反復による最適化は使わない。

求め方(48 kHz 以外):
1. 高域通過の段は、48 kHz の係数から双一次変換を逆にたどって遮断周波数と Q を求め、目的の周波数で変換し直す。
   利得は 48 kHz に揃える。
2. 高域を持ち上げる段は、|H|^2 が cos(w) の2次式どうしの比になることを使う。決めた5つの周波数で、2段を合わせた
   特性が規格と一致する条件は連立一次方程式になる。解いた2次式を、平方根だけで係数に戻す。
3. 5つの周波数は、atan(f / f0) の上のチェビシェフ点とする。f0 は、持ち上げる段の 48 kHz の係数から求める。
"""

import json
import sys
from decimal import Decimal as D
from decimal import getcontext
from pathlib import Path

getcontext().prec = 60

# ITU-R BS.1770 の表(48 kHz)。並びは b0, b1, b2, a1, a2
SHELF_48K = [D(x) for x in ("1.53512485958697", "-2.69169618940638", "1.19839281085285", "-1.69065929318241", "0.73248077421585")]
HIGHPASS_48K = [D(x) for x in ("1", "-2", "1", "-1.99004745483398", "0.99007225036621")]
RATES = [7350, 8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000,
         64000, 88200, 96000, 176400, 192000, 352800, 384000]
OUTPUT = Path(__file__).with_name("coefficients.json")


# --- 初等関数(級数) ---

def atan(x):
    halvings = 0
    while abs(x) > D("0.05"):
        x = x / (1 + (1 + x * x).sqrt())
        halvings += 1
    total, power, k = D(0), x, 1
    while total + power / k != total:
        total += power / k
        power = -power * x * x
        k += 2
    return total * 2**halvings


PI = 4 * atan(D(1))


def _series(x, term, k):
    total = D(0)
    while total + term != total:
        total += term
        term = -term * x * x / (k * (k + 1))
        k += 2
    return total


def cos(x):
    return _series(x, D(1), 1)


def tan(x):
    return _series(x, x, 2) / cos(x)


# --- 特性 ---

def power(c, x):
    """係数 c の |H|^2。x = cos(w)"""
    b0, b1, b2, a1, a2 = c

    def square(p, q, r):
        return p * p + q * q + r * r - 2 * p * r + 2 * q * (p + r) * x + 4 * p * r * x * x

    return square(b0, b1, b2) / square(D(1), a1, a2)


def response(sections, f, fs):
    x, result = cos(2 * PI * f / fs), D(1)
    for c in sections:
        result *= power(c, x)
    return result


def standard(f):
    return response([SHELF_48K, HIGHPASS_48K], f, 48000)


# --- 設計 ---

def analog(c):
    """双一次変換を逆にたどり、分母の周波数と 1/Q を返す。"""
    a1, a2 = c[3:]
    k = ((1 + a1 + a2) / (1 - a1 + a2)).sqrt()
    return atan(k) * 48000 / PI, 2 * (1 - a2) / (1 - a1 + a2) / k


def highpass(fs):
    f, inverse_q = analog(HIGHPASS_48K)

    def denominator(rate):
        k = tan(PI * f / rate)
        return k, 1 + k * inverse_q + k * k

    (k, a), (_, a48) = denominator(fs), denominator(48000)
    g = a48 / a
    return [g, -2 * g, g, 2 * (k * k - 1) / a, (1 - k * inverse_q + k * k) / a]


def solve(matrix, vector):
    """連立一次方程式(ガウス・ジョルダン法)"""
    n, m = len(vector), [[*row, v] for row, v in zip(matrix, vector)]
    for i in range(n):
        pivot = max(range(i, n), key=lambda r: abs(m[r][i]))
        m[i], m[pivot] = m[pivot], m[i]
        for r in range(n):
            if r != i:
                k = m[r][i] / m[i][i]
                m[r] = [u - k * v for u, v in zip(m[r], m[i])]
    return [m[i][n] / m[i][i] for i in range(n)]


def minimum_phase(p0, p1, p2):
    """|c0 + c1 z^-1 + c2 z^-2|^2 = p0 + p1 x + p2 x^2 となる最小位相の c0, c1, c2"""
    at_dc, at_nyquist = p0 + p1 + p2, p0 - p1 + p2
    assert at_dc > 0 and at_nyquist > 0
    even, c1 = (at_dc.sqrt() + at_nyquist.sqrt()) / 2, (at_dc.sqrt() - at_nyquist.sqrt()) / 2
    root = (even * even - p2).sqrt()
    return (even + root) / 2, c1, (even - root) / 2


def shelf(fs, second):
    f0, _ = analog(SHELF_48K)
    top = atan(D(min(48000, fs)) / 2 / f0)
    matrix, vector = [], []
    for i in range(5):
        f = f0 * tan(top * (1 - cos((2 * i + 1) * PI / 10)) / 2)
        x = cos(2 * PI * f / fs)
        g = standard(f) / power(second, x)
        matrix.append([D(1), x, x * x, -g * x, -g * x * x])
        vector.append(g)
    n0, n1, n2, d1, d2 = solve(matrix, vector)
    b, a = minimum_phase(n0, n1, n2), minimum_phase(D(1), d1, d2)
    return [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]]


def design(fs):
    if fs == 48000:
        sections = [SHELF_48K, HIGHPASS_48K]
    else:
        second = highpass(fs)
        sections = [shelf(fs, second), second]
    return [[float(v) for v in c] for c in sections]  # 最も近い倍精度の値に丸める


# --- 検査 ---

def decibel_range(ratios):
    ratios = list(ratios)
    return [10 * v.log10() for v in (min(ratios), max(ratios))]


def inspect(fs, sections):
    """丸めた後の係数を、正確な値として調べる。"""
    exact = [[D(v) for v in c] for c in sections]
    for *_, a1, a2 in exact:
        assert abs(a2) < 1 and abs(a1) < 1 + a2, f"{fs} Hz: 不安定"
    top = D(min(48000, fs)) / 2
    step = (top.ln() - D(20).ln()) / 1000
    grid = [min(top, 20 * (step * i).exp()) for i in range(1001)] + [20 + (top - 20) * i / 1000 for i in range(1001)]
    error = max(map(abs, decibel_range(response(exact, f, fs) / standard(f) for f in grid)))
    above = decibel_range(response(exact, D(f), fs) for f in range(24000, fs // 2 + 1, 500)) if fs > 48000 else None
    return error, above


def main():
    rates = {}
    print("周波数    規格の特性との最大差    24 kHz を超える帯域の利得")
    for fs in RATES:
        sections = design(fs)
        error, above = inspect(fs, sections)
        assert error < (D("0.001") if fs >= 22050 else D("0.03")), f"{fs} Hz: 差が大きい"
        print(f"{fs:<9} {error:.1e} dB" + (f"              {above[0]:.4f}〜{above[1]:.4f} dB" if above else ""))
        rates[str(fs)] = {"maxErrorDb": float(f"{error:.1e}"), "sections": sections}
    text = json.dumps({"source": "ITU-R BS.1770, 48 kHz coefficients", "order": ["b0", "b1", "b2", "a1", "a2"],
                       "rates": rates}, indent=2) + "\n"
    if "--check" in sys.argv[1:]:
        if OUTPUT.read_text(encoding="utf-8") != text:
            sys.exit("coefficients.json と一致しません")
        print("coefficients.json と完全に一致しました")
    else:
        OUTPUT.write_text(text, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
