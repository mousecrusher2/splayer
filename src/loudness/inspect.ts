import {
  ALL_FORMATS,
  BlobSource,
  EncodedPacketSink,
  Input,
  type InputAudioTrack,
  type InputVideoTrack,
  IsobmffInputFormat,
} from 'mediabunny'
import { extensionOf } from '@/input/classify'
import type { AudioSource } from './analyze'
import { snapFrameRate } from './frame-rate'
import type { Failed, Inspected, InspectRequest } from './protocol'
import { type AudioSummary, selectTrack } from './select-track'
import { unlistedCodec } from './unlisted-codec'

export type Inspection = Readonly<{
  response: Inspected | Failed
  /** `response.track` に当たる、解析の対象。 */
  source: AudioSource | null
  /** 全体の長さ(秒)を求める。最後まで読むことがある。分からなければ `null`。 */
  measureDuration: () => Promise<number | null>
}>

/** フレームレートを求めるときに調べるフレームの数(research.md の R10)。 */
const sampledFrames = 100

const isEnabled = async (track: InputAudioTrack | InputVideoTrack) => (await track.getDisposition()).default

async function measureFrameRate(track: InputVideoTrack | undefined): Promise<number | null> {
  try {
    const rate = (await track?.computePacketStats(sampledFrames))?.averagePacketRate ?? 0
    return rate > 0 && Number.isFinite(rate) ? snapFrameRate(rate) : null
  } catch {
    // 映像を調べられなくても、音声の解析は続けられる。
    return null
  }
}

/** 復号器の設定。Mediabunny が形式を答えなければ、形式だけで復号できる A-law と µ-law に限って作る。 */
async function decoderConfigOf(track: InputAudioTrack, codec: string): Promise<AudioDecoderConfig | null> {
  const config = await track.getDecoderConfig()
  if (config || (codec !== 'alaw' && codec !== 'ulaw')) return config
  const [sampleRate, numberOfChannels] = await Promise.all([
    track.getSampleRate(),
    track.getNumberOfChannels(),
  ])
  return { codec, sampleRate, numberOfChannels }
}

const audioSource = (
  track: InputAudioTrack,
  codec: string,
  measureDuration: Inspection['measureDuration'],
): AudioSource => ({
  codec,
  decoderConfig: () => decoderConfigOf(track, codec),
  duration: async () => {
    const recorded = await track.getDurationFromMetadata()
    if (recorded !== null) return recorded
    // 並行して調べると、ファイルの全体を2回読む。先に終えておけば、この音声の長さはすぐに求まる。
    await measureDuration()
    return track.computeDuration()
  },
  packets: () => new EncodedPacketSink(track).packets(),
})

async function inspectFile({ file, rule, playable }: InspectRequest): Promise<Inspection> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  const isMp4 = (await input.getFormat()) instanceof IsobmffInputFormat
  const audioTracks = await input.getAudioTracks()
  const videoTracks = await input.getVideoTracks()
  // 開けたファイルでは音声が鳴っているが、調べられない(Ogg の FLAC など)。構造を読めないときと同じに扱う。
  if (audioTracks.length === 0 && videoTracks.length === 0) throw new Error('映像も音声も見つかりません')
  const audio: AudioSummary[] = []
  for (const track of audioTracks) {
    const codec = (await track.getCodec()) ?? (await unlistedCodec(file, track))
    audio.push({ codec, enabled: await isEnabled(track) })
  }
  const videoFlags = await Promise.all(videoTracks.map(isEnabled))
  const selection = selectTrack(
    {
      audio,
      hasVideo: videoTracks.length > 0,
      videoEnabled: videoFlags.includes(true),
      isMp4,
      extension: extensionOf(file.name),
    },
    rule,
    playable,
  )
  const videoFps = await measureFrameRate(videoTracks[Math.max(videoFlags.indexOf(true), 0)])
  let measuring: Promise<number | null> | null = null
  const measureDuration = () => {
    measuring ??= input.computeDuration().catch(() => null)
    return measuring
  }
  const { track } = selection
  const selected = track && audioTracks[track.index]
  return {
    response: { type: 'inspected', videoFps, ...selection },
    source: selected ? audioSource(selected, track.codec, measureDuration) : null,
    measureDuration,
  }
}

/** ファイルの構造を調べる。WebCodecs がなくても動く。 */
export async function inspect(request: InspectRequest): Promise<Inspection> {
  try {
    return await inspectFile(request)
  } catch {
    const reason = typeof AudioDecoder === 'undefined' ? 'no-webcodecs' : 'unsupported'
    return { response: { type: 'failed', reason }, source: null, measureDuration: async () => null }
  }
}
