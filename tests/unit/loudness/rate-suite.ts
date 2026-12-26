import { describe, expect, it } from 'vitest'
import { LoudnessMeter } from '@/loudness/wasm'
import { integratedLoudness } from './reference'
import { tech3341Cases } from './signals'

/** FR-043 の周波数(Hz)。 */
export const sampleRates: readonly number[] = [
  7350, 8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200, 96000, 176400, 192000,
  352800, 384000,
]

/** WASM で計算する。sizes は1回に渡すサンプル数で、順に繰り返して使う。 */
export function measure(
  channels: readonly Float32Array[],
  sampleRate: number,
  weights: readonly number[],
  sizes: readonly number[],
): number | null {
  const meter = new LoudnessMeter(sampleRate, weights)
  const length = channels[0]!.length
  let start = 0
  for (let i = 0; start < length; i++) {
    const end = Math.min(start + sizes[i % sizes.length]!, length)
    channels.forEach((samples, index) => {
      meter.channel(index, end - start).set(samples.subarray(start, end))
    })
    meter.process(end - start)
    start = end
  }
  const result = meter.integrated()
  meter.free()
  return result
}

/** 音量が滑らかに変わり、2つのゲートがどちらも働くステレオの信号。 */
function varyingSignal(sampleRate: number): Float32Array[] {
  const tones = [
    [100, 1000, 3000],
    [40, 440, 2500],
  ]
  return tones.map((frequencies) =>
    Float32Array.from({ length: 20 * sampleRate }, (_, n) => {
      const seconds = n / sampleRate
      const level = 10 ** ((-45 + 35 * Math.sin((2 * Math.PI * seconds) / 7)) / 20)
      return frequencies.reduce((sum, f) => sum + (level / 3) * Math.sin(2 * Math.PI * f * seconds), 0)
    }),
  )
}

const varyingWeights = [1, 1]
const measureVarying = (sampleRate: number) =>
  measure(varyingSignal(sampleRate), sampleRate, varyingWeights, [4096])!

/**
 * from 以上 to 未満の周波数を確かめる。Vitest はファイルごとに並行して動くため、
 * 計算量がほぼ等しくなる範囲に分けて、別のファイルから呼ぶ。
 */
export function describeSampleRates(from: number, to: number): void {
  const targets = sampleRates.filter((rate) => from <= rate && rate < to)
  describe.each(targets)('%i Hz', { timeout: 60_000 }, (sampleRate) => {
    it.each(tech3341Cases)('EBU Tech 3341 のケース $number', ({ expected, weights, channels }) => {
      const signal = channels(sampleRate)
      const actual = measure(signal, sampleRate, weights, [4096])!
      expect(Math.abs(actual - expected)).toBeLessThanOrEqual(0.1)
      const reference = integratedLoudness(signal, sampleRate, weights)!
      expect(Math.abs(actual - reference)).toBeLessThanOrEqual(0.000001)
    })

    it('48 kHz の結果と一致する', () => {
      const difference = Math.abs(measureVarying(sampleRate) - measureVarying(48000))
      expect(difference).toBeLessThanOrEqual(sampleRate >= 22050 ? 0.001 : 0.03)
    })

    it('かたまりの大きさを変えても完全に一致する', () => {
      const signal = varyingSignal(sampleRate)
      const actual = measure(signal, sampleRate, varyingWeights, [4096])!
      const reference = integratedLoudness(signal, sampleRate, varyingWeights)!
      expect(Math.abs(actual - reference)).toBeLessThanOrEqual(0.000001)
      expect(measure(signal, sampleRate, varyingWeights, [1, 1152, 7, 960, 65537, 2, 1024])).toBe(actual)
      expect(measure(signal, sampleRate, varyingWeights, [signal[0]!.length])).toBe(actual)
    })
  })
}
