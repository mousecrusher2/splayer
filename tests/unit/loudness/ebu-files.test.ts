import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { measure } from './rate-suite'

/**
 * EBU Tech 3341 のケース 7 と 8。EBU が配布する音声が要るため、置いたフォルダーを環境変数
 * `EBU_LOUDNESS_DIR` で渡したときだけ実行する。音声はリポジトリに入れない。
 */
const directory = process.env.EBU_LOUDNESS_DIR

/** 16、24、32 ビットの整数の PCM を持つ WAV を読む。 */
function readWave(path: string): { sampleRate: number; channels: Float32Array[] } {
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

describe.runIf(directory)('EBU Tech 3341 のケース 7 と 8', () => {
  it.each(['7', '8'])('ケース %s は -23.0 LUFS になる', (number) => {
    const folder = directory ?? ''
    const name = readdirSync(folder).find((file) =>
      new RegExp(`^seq-3341-(2011-)?${number}\\D.*wav$`).test(file),
    )
    if (!name) throw new Error(`${folder} に、ケース ${number} の音声(seq-3341-…)がありません`)
    const { sampleRate, channels } = readWave(join(folder, name))
    const lufs = measure(channels, sampleRate, [1, 1], [4096])
    console.info(`ケース ${number}(${name}): ${lufs?.toFixed(3)} LUFS`)
    expect(Math.abs((lufs ?? Number.NaN) + 23)).toBeLessThanOrEqual(0.1)
  })
})
