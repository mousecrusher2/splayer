import type { PlayableCodecs, SelectionRule } from './protocol'

/** 標準にはあるが、既定で使えるブラウザは限られる。 */
type AudioTrackList = ArrayLike<Readonly<{ enabled: boolean }>>

/** `canPlayType` に渡す、コーデックの名前。 */
const codecStrings: Readonly<Record<string, string>> = {
  aac: 'mp4a.40.2',
  ac3: 'ac-3',
  eac3: 'ec-3',
  flac: 'flac',
  mp3: 'mp3',
  opus: 'opus',
  vorbis: 'vorbis',
}
const otherContainers = ['audio/x-matroska', 'audio/webm', 'audio/ogg']

/**
 * PCM は `canPlayType` の答えと実際が合わないため、実測した結果を使う(Chrome 159、Edge 159、Firefox 162)。
 * MP4/MOV の PCM は、Chromium だけが再生する。
 */
const wavePcm = ['pcm-u8', 'pcm-s16', 'pcm-s24', 'pcm-s32', 'pcm-f32', 'ulaw', 'alaw']
const chromiumMp4Pcm = ['pcm-s16', 'pcm-s16be', 'pcm-s24', 'pcm-s24be', 'pcm-s32', 'pcm-s32be', 'pcm-f32']

const isFirefox = () => navigator.userAgent.includes('Firefox/')

/**
 * ブラウザが再生できるコーデック。どの音声が鳴るかを推定する手掛かりにする(research.md の R5)。単体の MP3 や
 * FLAC だけに対応するブラウザもあるため、ここにないだけで、再生されないとは決められない(select-track.ts)。
 */
export function playableCodecs(video: HTMLVideoElement): PlayableCodecs {
  const canPlay = (type: string) => video.canPlayType(type) !== ''
  const supported = (containers: readonly string[]) =>
    Object.entries(codecStrings)
      .filter(([, name]) => containers.some((container) => canPlay(`${container}; codecs="${name}"`)))
      .map(([codec]) => codec)
  return {
    mp4: [...supported(['audio/mp4']), ...(isFirefox() ? [] : chromiumMp4Pcm)],
    other: [
      ...supported(otherContainers),
      ...(canPlay('audio/wav; codecs="1"') ? wavePcm : []),
      ...(canPlay('audio/wav; codecs="3"') ? ['pcm-f64'] : []),
    ],
  }
}

/** ブラウザに直接確かめられればその結果を、できなければエンジンごとの規則を返す。 */
export function selectionRule(video: HTMLVideoElement): SelectionRule {
  const { audioTracks } = video as { audioTracks?: AudioTrackList }
  if (audioTracks && audioTracks.length > 0) {
    const index = Array.from(audioTracks).findIndex(({ enabled }) => enabled)
    return { nativeIndex: index < 0 ? null : index }
  }
  return isFirefox() ? 'first-supported' : 'chromium'
}
