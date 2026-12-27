import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { measure } from './rate-suite'

/** EBU が配布する音声の置き場所。再配布できないため Git に含めない。取得の手順は quickstart.md の「準備」にある。 */
const directory = new URL('../../fixtures/ebu/', import.meta.url)

/** 16、24、32 ビットの整数の PCM を持つ WAV を読む。 */
function readWave(path: URL): { sampleRate: number; channels: Float32Array[] } {
  const bytes = readFileSync(path)
  const chunks = new Map<string, Buffer>()
  for (let offset = 12; offset + 8 <= bytes.length; ) {
    const size = bytes.readUInt32LE(offset + 4)
    chunks.set(bytes.toString('latin1', offset, offset + 4), bytes.subarray(offset + 8, offset + 8 + size))
    offset += 8 + size + (size % 2)
  }
  const format = chunks.get('fmt ')
  const data = chunks.get('data')
  if (!format || !data) throw new Error(`WAV として読めません: ${path}`)
  const width = format.readUInt16LE(14) / 8
  const count = format.readUInt16LE(2)
  const frames = Math.floor(data.length / (width * count))
  const channels = Array.from({ length: count }, (_, channel) =>
    Float32Array.from(
      { length: frames },
      (_, frame) => data.readIntLE((frame * count + channel) * width, width) / 2 ** (width * 8 - 1),
    ),
  )
  return { sampleRate: format.readUInt32LE(4), channels }
}

describe('EBU Tech 3341 のケース 7 と 8', () => {
  it.each([
    ['7', 'seq-3341-7_seq-3342-5-24bit.wav'],
    ['8', 'seq-3341-2011-8_seq-3342-6-24bit-v02.wav'],
  ])('ケース %s は -23.0 LUFS になる', (_number, name) => {
    const { sampleRate, channels } = readWave(new URL(name, directory))
    const lufs = measure(channels, sampleRate, [1, 1], [4096])
    expect(Math.abs((lufs ?? Number.NaN) + 23)).toBeLessThanOrEqual(0.1)
  })
})
