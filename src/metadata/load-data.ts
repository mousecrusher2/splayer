import type { DataKind } from '@/input/classify'
import { notify } from '@/session/notices'
import type { Store } from '@/session/store'
import { type Reader, readers } from './readers'
import { mergeReading } from './video-data'

export type DataFile = Readonly<{ kind: DataKind; file: File }>

/**
 * 動画データを読み込み、指定先の候補またはセッションにだけ反映する。読み込みの失敗は通知し、残りは使う(FR-027)。
 * 指定順と読み込み中の数は、読み込みを始める前にまとめて割り当てる。
 */
export function loadData(
  store: Store,
  targetId: number,
  files: readonly DataFile[],
  table: Partial<Record<DataKind, Reader>> = readers,
): void {
  const target = store.target(targetId)
  if (!target || files.length === 0) return
  const firstOrder = target.nextInputOrder
  store.updateTarget(targetId, ({ pendingData, nextInputOrder }) => ({
    pendingData: pendingData + files.length,
    nextInputOrder: nextInputOrder + files.length,
  }))
  files.forEach((file, index) => {
    void loadFile(store, targetId, file, firstOrder + index, table)
  })
}

async function loadFile(
  store: Store,
  targetId: number,
  { kind, file }: DataFile,
  inputOrder: number,
  table: Partial<Record<DataKind, Reader>>,
): Promise<void> {
  try {
    const reading = await table[kind]?.(file)
    if (reading) {
      store.updateTarget(targetId, ({ data }) => ({ data: mergeReading(data, reading, inputOrder) }))
    }
  } catch {
    // 破棄したセッションと候補の失敗は伝えない。
    if (store.target(targetId)) notify(store, { kind: 'unreadable-data', fileName: file.name })
  }
  store.updateTarget(targetId, ({ pendingData }) => ({ pendingData: pendingData - 1 }))
}
