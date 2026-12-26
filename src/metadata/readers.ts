import type { DataKind } from '@/input/classify'
import { readInfoJson } from './info-json'
import { readStoryboard } from './storyboard'
import { readSubtitle } from './subtitles'
import type { Reading } from './video-data'

/** ファイル1件を読み取る。読み取れなければ例外を投げる。 */
export type Reader = (file: File) => Promise<Reading>

/** 種類ごとの読み取り処理。US7 で残りを加える。 */
export const readers: Partial<Record<DataKind, Reader>> = {
  info: readInfoJson,
  subtitle: readSubtitle,
  storyboard: readStoryboard,
}
