import { describe, expect, it } from 'vitest'
import { LoudnessMeter, supportsSampleRate } from '@/loudness/wasm'
import table from '../../../specs/001-local-media-player/contracts/k-weighting/coefficients.json'
import { describeSampleRates, measure, sampleRates } from './rate-suite'
import { integratedLoudness } from './reference'

const rates: Record<string, { sections: number[][] }> = table.rates

/**
 * 係数の |H|^2 を cos(w) ではなく sin^2(w/2) の式で求める。
 * 低い周波数での桁落ちを避けるためである。
 */
function power(sections: readonly number[][], frequency: number, sampleRate: number): number {
  const s = Math.sin((Math.PI * frequency) / sampleRate) ** 2
  const square = (p: number, q: number, r: number) =>
    (p + q + r) ** 2 - 4 * s * (q * (p + r) + 4 * p * r) + 16 * p * r * s * s
  return sections.reduce((product, section) => {
    const [b0, b1, b2, a1, a2] = section as [number, number, number, number, number]
    return (product * square(b0, b1, b2)) / square(1, a1, a2)
  }, 1)
}

/** 20 Hz から top までを、対数と等間隔の両方で刻む。 */
const frequencies = (top: number) =>
  Array.from({ length: 1001 }, (_, i) => i / 1000).flatMap((x) => [20 * (top / 20) ** x, 20 + (top - 20) * x])

describe('係数', () => {
  it('表の周波数は FR-043 と一致する', () => {
    expect(Object.keys(rates).map(Number)).toEqual(sampleRates)
  })

  it.each(sampleRates)('%i Hz の特性は規格の特性と一致する', (sampleRate) => {
    const errors = frequencies(Math.min(48000, sampleRate) / 2).map((f) => {
      const actual = power(rates[sampleRate]!.sections, f, sampleRate)
      return Math.abs(10 * Math.log10(actual / power(rates[48000]!.sections, f, 48000)))
    })
    expect(Math.max(...errors)).toBeLessThanOrEqual(sampleRate >= 22050 ? 0.001 : 0.03)
  })
})

describe('supportsSampleRate', () => {
  it('表にある周波数だけを受け付ける', () => {
    expect(sampleRates.filter((rate) => !supportsSampleRate(rate))).toEqual([])
    expect([0, 37800, 44100.5, 50000, Number.NaN].filter(supportsSampleRate)).toEqual([])
  })
})

describe('LoudnessMeter', () => {
  it('表にない周波数では例外を投げる', () => {
    expect(() => new LoudnessMeter(50000, [1])).toThrow('50000')
  })

  it('ブロックが1つもないときと無音では値がない', () => {
    expect(measure([new Float32Array(19199).fill(0.5)], 48000, [1], [4096])).toBeNull()
    expect(measure([new Float32Array(96000)], 48000, [1], [4096])).toBeNull()
  })

  it('LFE は計算に入れない', () => {
    const tone = Float32Array.from({ length: 48000 }, (_, n) => 0.1 * Math.sin((2 * Math.PI * n) / 48))
    const silence = new Float32Array(48000)
    const weights = [1, 1, 1, 0, 1.41, 1.41]
    const channels = [tone, silence, silence, silence, silence, tone]
    const expected = measure(channels, 48000, weights, [4096])
    expect(expected).not.toBeNull()
    expect(measure(channels.with(3, tone), 48000, weights, [4096])).toBe(expected)
  })

  it('1つ目のチャンネルで領域を広げた後は、ほかのチャンネルの参照が無効にならない', () => {
    const meter = new LoudnessMeter(48000, [1, 1])
    for (const frames of [1024, 5_000_000]) {
      const views = [meter.channel(0, frames), meter.channel(1, frames)]
      expect(views.map((view) => view.length)).toEqual([frames, frames])
    }
    meter.free()
  })

  it('途中で WASM のメモリが拡張されても結果は変わらない', () => {
    const samples = Float32Array.from({ length: 96000 }, (_, n) => 0.1 * Math.sin(n / 10))
    const meter = new LoudnessMeter(48000, [1])
    const before = meter.channel(0, 48000)
    before.set(samples.subarray(0, 48000))
    meter.process(48000)

    // 今のメモリの全体より大きい領域を求めて、必ず拡張させる
    const other = new LoudnessMeter(48000, [1])
    other.channel(0, before.buffer.byteLength / Float32Array.BYTES_PER_ELEMENT)
    expect(before.length).toBe(0)

    meter.channel(0, 48000).set(samples.subarray(48000))
    meter.process(48000)
    expect(meter.integrated()).toBe(measure([samples], 48000, [1], [4096]))
    meter.free()
    other.free()
  })

  it('30分の音声でも検証用の実装と一致する', { timeout: 60_000 }, () => {
    // 前半だけ大きく鳴らし、前半の誤差が後半の小さい音に残らないことも確かめる
    const samples = Float32Array.from({ length: 1800 * 8000 }, (_, n) => {
      return (n < 900 * 8000 ? 0.9 : 0.3) * Math.sin((2 * Math.PI * (n % 80)) / 80)
    })
    const actual = measure([samples], 8000, [1], [960])!
    expect(Math.abs(actual - integratedLoudness([samples], 8000, [1])!)).toBeLessThanOrEqual(0.000001)
  })
})

describeSampleRates(0, 100_000)
