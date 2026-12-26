import type { Settings } from '@/storage/settings'

/** 「利用者の音量 × 補正の倍率」とミュートを設定する(FR-013)。 */
export function applyVolume(
  video: HTMLVideoElement,
  { volume, muted }: Pick<Settings, 'volume' | 'muted'>,
  gain = 1,
): void {
  video.volume = volume * gain
  video.muted = muted
}
