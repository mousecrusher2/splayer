import { channelWeights } from './channel-weights'
import type { Done, Failed } from './protocol'
import { LoudnessMeter, supportsSampleRate } from './wasm'

/** 解析する音声の読み取り口。 */
export type AudioSource = Readonly<{
  codec: string
  decoderConfig: () => Promise<AudioDecoderConfig | null>
  /** 音声の長さ(秒)。進み具合にだけ使う。 */
  duration: () => Promise<number>
  /** 先頭から順に、少しずつ読む。 */
  packets: () => AsyncIterable<Readonly<{ timestamp: number; toEncodedAudioChunk: () => EncodedAudioChunk }>>
}>

/** 復号を待つ塊の数の上限。これを超えたら、読み取りを止めて待つ。 */
const maxQueuedChunks = 32
const progressIntervalMilliseconds = 100

/** 計算できない形式の音声だった。 */
class UnsupportedAudio extends Error {
  readonly reason: Pick<Failed, 'sampleRate' | 'channels'>

  constructor(reason: Pick<Failed, 'sampleRate' | 'channels'> = {}) {
    super('この音声には対応していません')
    this.reason = reason
  }
}

/** 復号した音声を、先頭から順に計算に渡す。 */
class Measurement {
  #meter: LoudnessMeter | null = null
  #sampleRate = 0
  #channels = 0

  add(data: AudioData): void {
    const { sampleRate, numberOfChannels, numberOfFrames } = data
    // Firefox は、Vorbis の最初に長さ0の音声を返す。`copyTo` は、これを受け付けない。
    if (numberOfFrames === 0) return
    const meter = this.#meter ?? this.#start(sampleRate, numberOfChannels)
    if (sampleRate !== this.#sampleRate || numberOfChannels !== this.#channels) {
      throw new Error('音声の周波数かチャンネル数が途中で変わりました')
    }
    for (let index = 0; index < numberOfChannels; index += 1) {
      data.copyTo(meter.channel(index, numberOfFrames), { planeIndex: index, format: 'f32-planar' })
    }
    meter.process(numberOfFrames)
  }

  /** メタデータの値は復号後と異なることがあるため、最初に復号した音声の値を使う。 */
  #start(sampleRate: number, channels: number): LoudnessMeter {
    if (!supportsSampleRate(sampleRate)) throw new UnsupportedAudio({ sampleRate })
    const weights = channelWeights(channels)
    if (!weights) throw new UnsupportedAudio({ channels })
    this.#sampleRate = sampleRate
    this.#channels = channels
    this.#meter = new LoudnessMeter(sampleRate, weights)
    return this.#meter
  }

  result(): number | null {
    return this.#meter?.integrated() ?? null
  }

  free(): void {
    this.#meter?.free()
    this.#meter = null
  }
}

/** 24ビットの PCM を、下の桁に0を足して32ビットにする。値は変わらない。 */
function widenPcm(chunk: EncodedAudioChunk): EncodedAudioChunk {
  const narrow = new Uint8Array(chunk.byteLength)
  chunk.copyTo(narrow)
  const samples = Math.floor(narrow.length / 3)
  const wide = new Uint8Array(samples * 4)
  // リトルエンディアンなので、先頭の1バイトが最も下の桁になる。
  for (let index = 0; index < samples; index += 1) {
    wide[index * 4 + 1] = narrow[index * 3] ?? 0
    wide[index * 4 + 2] = narrow[index * 3 + 1] ?? 0
    wide[index * 4 + 3] = narrow[index * 3 + 2] ?? 0
  }
  const { type, timestamp, duration } = chunk
  const init: EncodedAudioChunkInit = { type, timestamp, data: wide }
  if (duration !== null) init.duration = duration
  return new EncodedAudioChunk(init)
}

/** 復号器の設定と、復号器に渡す前の塊の変換。 */
type Decoding = Readonly<{
  config: AudioDecoderConfig
  convert: (chunk: EncodedAudioChunk) => EncodedAudioChunk
}>

/**
 * Chrome と Edge は、24ビットの PCM を復号した `AudioData` の `copyTo` で、タブごと落ちる(research.md の R2)。
 * 32ビットとして復号して避ける。
 */
function decodingOf(config: AudioDecoderConfig): Decoding {
  return config.codec === 'pcm-s24'
    ? { config: { ...config, codec: 'pcm-s32' }, convert: widenPcm }
    : { config, convert: (chunk) => chunk }
}

/** 減らない進み具合を、間隔を空けて知らせる。 */
function progressReporter(duration: number, onProgress: (ratio: number) => void) {
  let reported = 0
  let nextTime = performance.now() + progressIntervalMilliseconds
  onProgress(0)
  return (seconds: number) => {
    const now = performance.now()
    const ratio = Math.min(seconds / duration, 1)
    if (now < nextTime || !(ratio > reported)) return
    nextTime = now + progressIntervalMilliseconds
    reported = ratio
    onProgress(ratio)
  }
}

async function decodeAll(
  source: AudioSource,
  { config, convert }: Decoding,
  measurement: Measurement,
  report: (seconds: number) => void,
): Promise<void> {
  // 型を注釈で書くと、下の `while` で `null` のままとみなされる。
  let failure = null as { error: unknown } | null
  let wake = () => {}
  const fail = (error: unknown) => {
    failure ??= { error }
    wake()
  }
  const throwIfFailed = () => {
    if (failure) throw failure.error
  }

  const decoder = new AudioDecoder({
    output: (data) => {
      try {
        if (!failure) measurement.add(data)
      } catch (error) {
        fail(error)
      } finally {
        data.close()
      }
    },
    error: fail,
  })
  decoder.ondequeue = () => wake()
  try {
    decoder.configure(config)
    for await (const packet of source.packets()) {
      while (!failure && decoder.decodeQueueSize >= maxQueuedChunks) {
        await new Promise<void>((resolve) => {
          wake = resolve
        })
      }
      throwIfFailed()
      decoder.decode(convert(packet.toEncodedAudioChunk()))
      report(packet.timestamp)
    }
    throwIfFailed()
    await decoder.flush()
    throwIfFailed()
  } finally {
    if (decoder.state !== 'closed') decoder.close()
  }
}

/** 音声の全体を1つの復号器で順に復号し、統合ラウドネスを求める。 */
export async function analyze(
  source: AudioSource,
  onProgress: (ratio: number) => void,
): Promise<Done | Failed> {
  if (typeof AudioDecoder === 'undefined') return { type: 'failed', reason: 'no-webcodecs' }
  const { codec } = source
  const measurement = new Measurement()
  try {
    const original = await source.decoderConfig()
    if (!original) throw new UnsupportedAudio()
    const decoding = decodingOf(original)
    if (!(await AudioDecoder.isConfigSupported(decoding.config)).supported) throw new UnsupportedAudio()
    await decodeAll(source, decoding, measurement, progressReporter(await source.duration(), onProgress))
    return { type: 'done', lufs: measurement.result() }
  } catch (error) {
    return error instanceof UnsupportedAudio
      ? { type: 'failed', reason: 'unsupported', codec, ...error.reason }
      : { type: 'failed', reason: 'error', codec }
  } finally {
    measurement.free()
  }
}
