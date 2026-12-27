import type { NON_PCM_AUDIO_CODECS } from 'mediabunny'
import type { SelectionRule, UnplayableCodecs } from './protocol'

/** 標準にはあるが、既定で使えるブラウザは限られる。 */
type AudioTrackList = ArrayLike<Readonly<{ enabled: boolean }>>

/** `canPlayType` に渡す、コーデックの名前。PCM は、答えと実際が合わないため尋ねない(research.md の R5)。 */
const codecStrings: Readonly<Record<(typeof NON_PCM_AUDIO_CODECS)[number], string>> = {
  aac: 'mp4a.40.2',
  ac3: 'ac-3',
  dts: 'dtsc',
  eac3: 'ec-3',
  flac: 'flac',
  mp3: 'mp3',
  opus: 'opus',
  truehd: 'mlpa',
  vorbis: 'vorbis',
}
const otherContainers = ['audio/x-matroska', 'audio/webm', 'audio/ogg']

/**
 * ブラウザが再生できないと答えたコーデック。どの音声が鳴るかを推定する手掛かりにする。単体の MP3 や FLAC だけに
 * 対応するブラウザもあるため、ここにあるだけで、再生されないとは決められない(select-track.ts)。
 */
export function unplayableCodecs(video: HTMLVideoElement): UnplayableCodecs {
  const rejected = (containers: readonly string[]) =>
    Object.entries(codecStrings)
      .filter(([, name]) =>
        containers.every((container) => video.canPlayType(`${container}; codecs="${name}"`) === ''),
      )
      .map(([codec]) => codec)
  return { mp4: rejected(['audio/mp4']), other: rejected(otherContainers) }
}

/** ブラウザに直接確かめられればその結果を、できなければエンジンごとの規則を返す。 */
export function selectionRule(video: HTMLVideoElement): SelectionRule {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 一部のブラウザにだけあり、標準の型定義にない。
  const { audioTracks } = video as { audioTracks?: AudioTrackList }
  if (audioTracks && audioTracks.length > 0) {
    const index = Array.from(audioTracks).findIndex(({ enabled }) => enabled)
    return { nativeIndex: index < 0 ? null : index }
  }
  return navigator.userAgent.includes('Firefox/') ? 'first-supported' : 'chromium'
}
