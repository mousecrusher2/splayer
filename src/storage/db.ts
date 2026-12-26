const databaseName = 'splayer'
const storeNames = ['loudness', 'positions'] as const
export type StoreName = (typeof storeNames)[number]

let opening: Promise<IDBDatabase | null> | null = null

/** 開けなければ、保存先がないものとして扱う。 */
function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(databaseName, 1)
      request.onupgradeneeded = () => {
        for (const name of storeNames) request.result.createObjectStore(name, { keyPath: 'key' })
      }
      request.onsuccess = () => {
        const database = request.result
        // サイトデータの削除などで閉じられたら、次に使うときに開き直す。
        database.onclose = () => {
          opening = null
        }
        resolve(database)
      }
      request.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/** 要求を1つ実行する。書き込みは、確定してから終わる。失敗したら例外を投げずに `undefined` を返す。 */
async function run<T>(
  name: StoreName,
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  opening ??= openDatabase()
  const database = await opening
  if (!database) return undefined
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(name, mode)
      const pending = request(transaction.objectStore(name))
      transaction.oncomplete = () => resolve(pending.result)
      transaction.onerror = () => resolve(undefined)
      transaction.onabort = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  })
}

/** 読み出せない場合も、記録がない場合と同じく `undefined` を返す。中身の検証は呼び出し側で行う。 */
export const readRecord = (name: StoreName, key: IDBValidKey): Promise<unknown> =>
  run(name, 'readonly', (store) => store.get(key))

export async function writeRecord(name: StoreName, record: Readonly<{ key: IDBValidKey }>): Promise<void> {
  await run(name, 'readwrite', (store) => store.put(record))
}

export async function deleteRecord(name: StoreName, key: IDBValidKey): Promise<void> {
  await run(name, 'readwrite', (store) => store.delete(key))
}
