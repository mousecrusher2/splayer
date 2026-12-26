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
 * `canPlayType` の答えと実際が合わない形式は、実測した結果を使う(Chrome 159、Edge 159、Firefox 162。
 * research.md の R5)。`other` の PCM は、映像と一緒に入れられる Matroska で鳴るもの。音声だけの WAV は、
 * ここになくても鳴るものとして扱う(select-track.ts)。
 */
const chromiumPcm = [
  ...['pcm-u8', 'pcm-s16', 'pcm-s16be', 'pcm-s24', 'pcm-s24be', 'pcm-s32', 'pcm-f32'],
  ...['alaw', 'ulaw'],
]
const measuredCodecs = {
  chromium: { mp4: [...chromiumPcm, 'vorbis'], other: chromiumPcm },
  // Firefox は、Matroska のビッグエンディアンの PCM を雑音として鳴らすため、鳴らないものとして扱う。
  firefox: { mp4: [], other: ['pcm-u8', 'pcm-s16', 'pcm-s24'] },
} as const satisfies Record<string, PlayableCodecs>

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
  const measured = measuredCodecs[isFirefox() ? 'firefox' : 'chromium']
  return {
    mp4: [...supported(['audio/mp4']), ...measured.mp4],
    other: [...supported(otherContainers), ...measured.other],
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
