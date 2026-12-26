import type { Done, Failed } from './protocol'

/** 解析する音声の読み取り口。 */
export type AudioSource = Readonly<{
  codec: string
  decoderConfig: () => Promise<AudioDecoderConfig | null>
  /** 音声の長さ(秒)。進み具合にだけ使う。 */
  duration: () => Promise<number>
  /** 先頭から順に、少しずつ読む。 */
  packets: () => AsyncIterable<Readonly<{ timestamp: number; toEncodedAudioChunk: () => EncodedAudioChunk }>>
}>

export async function analyze(
  _source: AudioSource,
  _onProgress: (ratio: number) => void,
): Promise<Done | Failed> {
  throw new Error('未実装')
}
