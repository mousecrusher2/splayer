import type { Settings } from '@/storage/settings'
import { setOutputGain } from './gain'

let volumeIsFixed: boolean | null = null

/** `volume` を変えられない環境(iPhone と iPad)かを、設定した値を読み戻して調べる(research.md の R4)。 */
function hasFixedVolume(video: HTMLVideoElement): boolean {
  if (volumeIsFixed === null) {
    video.volume = 0.5
    volumeIsFixed = video.volume !== 0.5
  }
  return volumeIsFixed
}

/** 「利用者の音量 × 補正の倍率」とミュートを設定する(FR-013)。 */
export function applyVolume(
  video: HTMLVideoElement,
  { volume, muted }: Pick<Settings, 'volume' | 'muted'>,
  gain: number,
): void {
  if (hasFixedVolume(video)) setOutputGain(video, volume * gain)
  else video.volume = volume * gain
  video.muted = muted
}
