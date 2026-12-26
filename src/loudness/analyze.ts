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
  config: AudioDecoderConfig,
  measurement: Measurement,
  report: (seconds: number) => void,
): Promise<void> {
  let failure: { error: unknown } | null = null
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
      decoder.decode(packet.toEncodedAudioChunk())
      report(packet.timestamp)
    }
    throwIfFailed()
    await decoder.flush()
    throwIfFailed()
  } finally {
    if (decoder.state !== 'closed') decoder.close()
  }
}

/** 音声の全体を1つの復号器で順に復号し、統合ラウドネスを求める(contracts/loudness-worker.md)。 */
export async function analyze(
  source: AudioSource,
  onProgress: (ratio: number) => void,
): Promise<Done | Failed> {
  if (typeof AudioDecoder === 'undefined') return { type: 'failed', reason: 'no-webcodecs' }
  const { codec } = source
  const measurement = new Measurement()
  try {
    const config = await source.decoderConfig()
    if (!config || !(await AudioDecoder.isConfigSupported(config)).supported) throw new UnsupportedAudio()
    await decodeAll(source, config, measurement, progressReporter(await source.duration(), onProgress))
    return { type: 'done', lufs: measurement.result() }
  } catch (error) {
    return error instanceof UnsupportedAudio
      ? { type: 'failed', reason: 'unsupported', codec, ...error.reason }
      : { type: 'failed', reason: 'error', codec }
  } finally {
    measurement.free()
  }
}
