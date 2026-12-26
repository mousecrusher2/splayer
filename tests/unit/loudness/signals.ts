/** EBU Tech 3341 の試験信号のうち、合成できるケース 1〜6。どれも 1 kHz の正弦波である。 */
export type Tech3341Case = {
  number: number
  /** 期待する統合ラウドネス(LUFS)。許容差は ±0.1 LU。 */
  expected: number
  weights: readonly number[]
  channels: (sampleRate: number) => Float32Array[]
}

/** 続けて鳴らす音。[ピーク(dBFS), 長さ(秒)] の並び。 */
type Tones = readonly (readonly [peak: number, seconds: number])[]

const amplitude = (decibels: number) => 10 ** (decibels / 20)

function sine(sampleRate: number, tones: Tones): Float32Array {
  const ends: number[] = []
  let seconds = 0
  for (const [, length] of tones) {
    seconds += length
    ends.push(Math.round(seconds * sampleRate))
  }
  const samples = new Float32Array(ends.at(-1) ?? 0)
  let start = 0
  tones.forEach(([peak], i) => {
    const gain = amplitude(peak)
    // 周期の端数を整数で落とし、長い信号でも位相の誤差が増えないようにする
    for (let n = start; n < ends[i]!; n++) {
      samples[n] = gain * Math.sin((2 * Math.PI * ((1000 * n) % sampleRate)) / sampleRate)
    }
    start = ends[i]!
  })
  return samples
}

/** 左右に同じ音を入れたステレオ。 */
const stereo = (number: number, expected: number, tones: Tones): Tech3341Case => ({
  number,
  expected,
  weights: [1, 1],
  channels: (sampleRate) => {
    const samples = sine(sampleRate, tones)
    return [samples, samples]
  },
})

export const tech3341Cases: readonly Tech3341Case[] = [
  stereo(1, -23, [[-23, 20]]),
  stereo(2, -33, [[-33, 20]]),
  stereo(3, -23, [
    [-36, 10],
    [-23, 60],
    [-36, 10],
  ]),
  stereo(4, -23, [
    [-72, 10],
    [-36, 10],
    [-23, 60],
    [-36, 10],
    [-72, 10],
  ]),
  stereo(5, -23, [
    [-26, 20],
    [-20, 20.1],
    [-26, 20],
  ]),
  {
    number: 6,
    expected: -23,
    weights: [1, 1, 1, 1.41, 1.41],
    channels: (sampleRate) => [-28, -28, -24, -30, -30].map((peak) => sine(sampleRate, [[peak, 20]])),
  },
]
