import type { DataKind } from '@/input/classify'
import type { Reading } from './video-data'

/** ファイル1件を読み取る。読み取れなければ例外を投げる。 */
export type Reader = (file: File) => Promise<Reading>

/** 種類ごとの読み取り処理。US5〜US7 で加える。 */
export const readers: Partial<Record<DataKind, Reader>> = {}
