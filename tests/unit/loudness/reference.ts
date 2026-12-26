/**
 * ITU-R BS.1770 の統合ラウドネスを、規格の式のとおりに計算する検証用の実装。
 * 計算を減らす工夫はせず、二乗和もブロックごとに求め直す。
 */
import table from '../../../specs/001-local-media-player/contracts/k-weighting/coefficients.json' with {
  type: 'json',
}

const rates: Record<string, { sections: number[][] }> = table.rates

const loudness = (power: number) => -0.691 + 10 * Math.log10(power)
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/** y[n] = b0 x[n] + b1 x[n-1] + b2 x[n-2] - a1 y[n-1] - a2 y[n-2] */
function filter(input: Float32Array | Float64Array, section: readonly number[]): Float64Array {
  const [b0, b1, b2, a1, a2] = section as [number, number, number, number, number]
  const output = new Float64Array(input.length)
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  for (let n = 0; n < input.length; n++) {
    const x = input[n]!
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    output[n] = y
    x2 = x1
    x1 = x
    y2 = y1
    y1 = y
  }
  return output
}

/** 400 ms ブロックごとの平均二乗。末尾の足りないブロックは含めない。 */
function meanSquares(samples: Float64Array, sampleRate: number): number[] {
  const length = Math.round(0.4 * sampleRate)
  const result: number[] = []
  for (let k = 0; ; k++) {
    const start = Math.floor((k * sampleRate) / 10 + 0.5)
    if (start + length > samples.length) return result
    let sum = 0
    for (let n = start; n < start + length; n++) sum += samples[n]! * samples[n]!
    result.push(sum / length)
  }
}

/** 統合ラウドネス(LUFS)。ゲートを通るブロックがなければ null。weights はチャンネルの重み。 */
export function integratedLoudness(
  channels: readonly Float32Array[],
  sampleRate: number,
  weights: readonly number[],
): number | null {
  const sections = rates[sampleRate]?.sections
  if (!sections) throw new RangeError(`${sampleRate} Hz の係数はありません`)
  if (channels.length !== weights.length) throw new RangeError('チャンネル数と重みの数が異なります')

  const z = channels.map((samples) =>
    meanSquares(sections.reduce<Float32Array | Float64Array>(filter, samples) as Float64Array, sampleRate),
  )
  const powerOf = (block: number) => weights.reduce((sum, weight, i) => sum + weight * z[i]![block]!, 0)
  const powers = Array.from(z[0]?.keys() ?? [], powerOf)

  const absolute = powers.filter((power) => loudness(power) > -70)
  if (absolute.length === 0) return null
  const threshold = loudness(mean(absolute)) - 10
  const relative = absolute.filter((power) => loudness(power) > threshold)
  return relative.length === 0 ? null : loudness(mean(relative))
}
