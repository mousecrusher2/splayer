import { vi } from 'vitest'

/**
 * `@/storage/db` の代わり。`failing` に入れた操作は、実際と同じく例外を投げずに失敗する。使うテストでは
 * `vi.mock('@/storage/db', () => import('../storage/memory-db'))` を呼ぶ。
 */
export const records = new Map<string, unknown>()
export const failing = new Set<'read' | 'write'>()

const address = (name: string, key: IDBValidKey) => JSON.stringify([name, key])

export function resetRecords(): void {
  records.clear()
  failing.clear()
  vi.clearAllMocks()
}

/** 検証を通さずに、記録をそのまま置く。 */
export const putRaw = (name: string, key: IDBValidKey, record: unknown) =>
  records.set(address(name, key), record)
export const getRaw = (name: string, key: IDBValidKey) => records.get(address(name, key))

export const readRecord = vi.fn(async (name: string, key: IDBValidKey) =>
  failing.has('read') ? undefined : getRaw(name, key),
)
export const writeRecord = vi.fn(async (name: string, record: { key: IDBValidKey }) => {
  if (!failing.has('write')) putRaw(name, record.key, record)
})
export const deleteRecord = vi.fn(async (name: string, key: IDBValidKey) => {
  records.delete(address(name, key))
})
