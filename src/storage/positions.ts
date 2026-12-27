import type { FileId } from '@/session/types'
import { deleteRecord, readRecord, writeRecord } from './db'

type PositionRecord = Readonly<{ key: FileId; time: number }>

/** 保存した位置。記録がない、読み出せない、または値が正しくなければ `null`。 */
export async function readPosition(fileId: FileId): Promise<number | null> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 使う項目の型は、下で確かめる。
  const record = (await readRecord('positions', fileId)) as Partial<PositionRecord> | undefined
  const time = record?.time
  return typeof time === 'number' && Number.isFinite(time) && time >= 0 ? time : null
}

export function writePosition(fileId: FileId, time: number): Promise<void> {
  const record: PositionRecord = { key: fileId, time }
  return writeRecord('positions', record)
}

export const deletePosition = (fileId: FileId): Promise<void> => deleteRecord('positions', fileId)
