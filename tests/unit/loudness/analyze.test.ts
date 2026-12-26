import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type AudioSource, analyze } from '@/loudness/analyze'

type Format = { sampleRate: number; channels: number }

/** 復号した音声の代わり。大きさの分かっている正弦波を持つ。 */
class FakeAudioData {
  static open = 0
  readonly sampleRate: number
  readonly numberOfChannels: number
  readonly numberOfFrames: number
  readonly #start: number

  constructor({ sampleRate, channels }: Format, frames: number, start: number) {
    this.sampleRate = sampleRate
    this.numberOfChannels = channels
    this.numberOfFrames = frames
    this.#start = start
    FakeAudioData.open += 1
  }

  copyTo(target: Float32Array, { format }: AudioDataCopyToOptions) {
    expect(format).toBe('f32-planar')
    if (this.numberOfFrames === 0) throw new RangeError('コピーする音声がありません')
    expect(target).toHaveLength(this.numberOfFrames)
    for (let i = 0; i < target.length; i += 1) {
      target[i] = 0.1 * Math.sin((2 * Math.PI * 997 * (this.#start + i)) / this.sampleRate)
    }
  }

  close() {
    FakeAudioData.open -= 1
  }
}

type Script = {
  formats: Format[]
  supported?: boolean
  failAt?: number
  /** 長さ0の音声だけを返す塊の番号。 */
  emptyAt?: readonly number[]
}

/** 塊を1つ渡されるたびに、台本のとおりの音声を1つ返す復号器。 */
function stubDecoder({ formats, supported = true, failAt, emptyAt = [] }: Script) {
  const configured: AudioDecoderConfig[] = []
  const chunks: EncodedAudioChunk[] = []
  class FakeDecoder extends EventTarget {
    static isConfigSupported = async (config: AudioDecoderConfig) => ({ supported, config })
    state = 'unconfigured'
    decodeQueueSize = 0
    #decoded = 0
    #count = 0
    #start = 0
    readonly #init: AudioDecoderInit
    constructor(init: AudioDecoderInit) {
      super()
      this.#init = init
    }
    configure(config: AudioDecoderConfig) {
      this.state = 'configured'
      configured.push(config)
    }
    decode(chunk: EncodedAudioChunk) {
      chunks.push(chunk)
      if (this.#count === failAt) {
        this.state = 'closed'
        this.#init.error(new DOMException('broken', 'EncodingError'))
        return
      }
      const format = formats[this.#count % formats.length]!
      this.#decoded += 1
      if (emptyAt.includes(this.#decoded - 1)) {
        this.#init.output(new FakeAudioData(format, 0, this.#start) as unknown as AudioData)
        return
      }
      const frames = format.sampleRate / 10
      this.#init.output(new FakeAudioData(format, frames, this.#start) as unknown as AudioData)
      this.#start += frames
      this.#count += 1
    }
    async flush() {
      if (this.state !== 'configured') throw new DOMException('closed', 'InvalidStateError')
    }
    close() {
      this.state = 'closed'
    }
  }
  vi.stubGlobal('AudioDecoder', FakeDecoder)
  return { configured, chunks }
}

/** 圧縮した音声の塊の代わり。 */
class FakeChunk {
  readonly type: EncodedAudioChunkType
  readonly timestamp: number
  readonly duration: number | null
  readonly byteLength: number
  readonly bytes: Uint8Array

  constructor({ type, timestamp, duration, data }: EncodedAudioChunkInit) {
    this.type = type
    this.timestamp = timestamp
    this.duration = duration ?? null
    this.bytes = data as Uint8Array
    this.byteLength = data.byteLength
  }

  copyTo(target: Uint8Array) {
    target.set(this.bytes)
  }
}

/** メタデータは、どの場合も 22.05 kHz の2チャンネルを名乗る。 */
const metadata: AudioDecoderConfig = { codec: 'mp4a.40.5', sampleRate: 22050, numberOfChannels: 2 }

function source(overrides: Partial<AudioSource> = {}): AudioSource {
  return {
    codec: 'aac',
    decoderConfig: async () => metadata,
    duration: async () => 2,
    async *packets() {
      for (let i = 0; i < 20; i += 1) yield { timestamp: i / 10, toEncodedAudioChunk: () => ({}) as never }
    },
    ...overrides,
  }
}

const run = (target = source()) => analyze(target, () => {})

beforeEach(() => {
  FakeAudioData.open = 0
})
afterEach(() => {
  // どの終わり方でも、復号した音声を残さない。
  expect(FakeAudioData.open).toBe(0)
  vi.unstubAllGlobals()
})

describe('音声の解析', () => {
  it('復号した音声の周波数で計算する', async () => {
    // 0.1(-20 dB)の正弦波は、2チャンネルで約 -20 LUFS になる。周波数を誤ると、この値から外れる。
    for (const sampleRate of [44100, 48000]) {
      stubDecoder({ formats: [{ sampleRate, channels: 2 }] })
      const result = await run()
      expect(result.type).toBe('done')
      expect(result.type === 'done' && result.lufs).toBeCloseTo(-20, 1)
    }
  })

  it('長さ0の音声が混ざっても、結果は変わらない', async () => {
    const formats = [{ sampleRate: 48000, channels: 2 }]
    const packets = (count: number) => ({
      async *packets() {
        for (let i = 0; i < count; i += 1) {
          yield { timestamp: i / 10, toEncodedAudioChunk: () => ({}) as never }
        }
      },
    })
    stubDecoder({ formats })
    const expected = await run(source(packets(20)))
    expect(expected.type).toBe('done')
    // Firefox は、Vorbis の最初に長さ0の音声を返す。
    stubDecoder({ formats, emptyAt: [0, 7, 22] })
    expect(await run(source(packets(23)))).toEqual(expected)
  })

  it('24ビットの PCM は、値を変えずに32ビットに広げて復号する', async () => {
    vi.stubGlobal('EncodedAudioChunk', FakeChunk)
    const { configured, chunks } = stubDecoder({ formats: [{ sampleRate: 48000, channels: 2 }] })
    const samples = [0, 1, -1, 0x123456, -0x123456, 0x7fffff, -0x800000, 256]
    const data = Uint8Array.from(samples.flatMap((value) => [value, value >> 8, value >> 16]))
    const chunk = new FakeChunk({ type: 'key', timestamp: 1000, duration: 500, data })
    const result = await run(
      source({
        codec: 'pcm-s24',
        decoderConfig: async () => ({ codec: 'pcm-s24', sampleRate: 48000, numberOfChannels: 2 }),
        async *packets() {
          yield { timestamp: 0, toEncodedAudioChunk: () => chunk as unknown as EncodedAudioChunk }
        },
      }),
    )
    expect(result.type).toBe('done')
    expect(configured).toEqual([{ codec: 'pcm-s32', sampleRate: 48000, numberOfChannels: 2 }])
    const [wide] = chunks as unknown as FakeChunk[]
    expect(wide).toMatchObject({ type: 'key', timestamp: 1000, duration: 500 })
    const values = new Int32Array(wide!.bytes.buffer)
    expect([...values]).toEqual(samples.map((value) => value * 256))
  })

  it('進み具合を、減らさずに 0〜1 で知らせる', async () => {
    stubDecoder({ formats: [{ sampleRate: 48000, channels: 2 }] })
    const ratios: number[] = []
    await analyze(source(), (ratio) => ratios.push(ratio))
    expect(ratios.length).toBeGreaterThan(0)
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b))
    expect(ratios.every((ratio) => ratio >= 0 && ratio <= 1)).toBe(true)
  })

  it('AudioDecoder がなければ、no-webcodecs で失敗する', async () => {
    vi.stubGlobal('AudioDecoder', undefined)
    expect(await run()).toEqual({ type: 'failed', reason: 'no-webcodecs' })
  })

  it('対応していない形式では、コーデックを付けて unsupported で失敗する', async () => {
    const expected = { type: 'failed', reason: 'unsupported', codec: 'aac' }
    stubDecoder({ formats: [], supported: false })
    expect(await run()).toEqual(expected)
    stubDecoder({ formats: [] })
    expect(await run(source({ decoderConfig: async () => null }))).toEqual(expected)
  })

  it('表にない周波数では、周波数を付けて unsupported で失敗する', async () => {
    stubDecoder({ formats: [{ sampleRate: 37800, channels: 2 }] })
    expect(await run()).toEqual({ type: 'failed', reason: 'unsupported', codec: 'aac', sampleRate: 37800 })
  })

  it.each([3, 4, 7, 8])(
    '%i チャンネルでは、チャンネル数を付けて unsupported で失敗する',
    async (channels) => {
      stubDecoder({ formats: [{ sampleRate: 48000, channels }] })
      expect(await run()).toEqual({ type: 'failed', reason: 'unsupported', codec: 'aac', channels })
    },
  )

  it.each([
    ['周波数', { sampleRate: 44100, channels: 2 }],
    ['チャンネル数', { sampleRate: 48000, channels: 1 }],
  ])('途中で%sが変わったら、error で失敗する', async (_, changed) => {
    stubDecoder({ formats: [{ sampleRate: 48000, channels: 2 }, changed] })
    expect(await run()).toMatchObject({ type: 'failed', reason: 'error' })
  })

  it('途中で復号に失敗したら、それまでの結果を使わずに error で失敗する', async () => {
    stubDecoder({ formats: [{ sampleRate: 48000, channels: 2 }], failAt: 10 })
    expect(await run()).toMatchObject({ type: 'failed', reason: 'error' })
  })

  it('読み取りに失敗したら、error で失敗する', async () => {
    stubDecoder({ formats: [{ sampleRate: 48000, channels: 2 }] })
    const broken = source({
      // biome-ignore lint/correctness/useYield: 最初の読み取りで失敗する場合を表す。
      async *packets() {
        throw new Error('読み取れない')
      },
    })
    expect(await run(broken)).toMatchObject({ type: 'failed', reason: 'error' })
  })
})
