import { algorithmVersion } from '@/loudness/algorithm'
import type { AudioTrackInfo } from '@/loudness/protocol'
import type { FileId } from '@/session/types'
import { readRecord, writeRecord } from './db'

export type LoudnessKey = [fileId: FileId, trackKey: string, algorithm: number]
export type LoudnessRecord = Readonly<{ key: LoudnessKey; lufs: number | null }>

export const loudnessKey = (fileId: FileId, { index, codec }: AudioTrackInfo): LoudnessKey => [
  fileId,
  `${index}:${codec}`,
  algorithmVersion,
]

/** 使える記録。記録がない、読み出せない、または値が正しくなければ `null`。 */
export async function readLoudness(key: LoudnessKey): Promise<LoudnessRecord | null> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 使う項目の型は、下で確かめる。
  const record = (await readRecord('loudness', key)) as Partial<LoudnessRecord> | null | undefined
  const lufs = record?.lufs
  return lufs === null || (typeof lufs === 'number' && Number.isFinite(lufs)) ? { key, lufs } : null
}

/** 最後まで終わった結果だけを渡す。`null` は、値が定まらなかったことを表す。 */
export function writeLoudness(key: LoudnessKey, lufs: number | null): Promise<void> {
  const record: LoudnessRecord = { key, lufs }
  return writeRecord('loudness', record)
}
