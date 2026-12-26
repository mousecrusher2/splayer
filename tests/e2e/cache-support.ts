import type { Page } from '@playwright/test'
import { chooseFiles, expect, expectPlaying } from './support'

export type StoredLoudness = { key: [fileId: string, trackKey: string, algorithm: number]; lufs: unknown }

/** 保存されたラウドネスの記録をすべて読む。 */
export const readRecords = (page: Page): Promise<StoredLoudness[]> =>
  page.evaluate(async () => {
    // アプリより先に開くと、中身のないデータベースを作ってしまう。
    const databases = await indexedDB.databases()
    if (!databases.some(({ name }) => name === 'splayer')) return []
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('splayer')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const database = request.result
        const all = database.transaction('loudness').objectStore('loudness').getAll()
        all.onsuccess = () => {
          database.close()
          resolve(all.result)
        }
        all.onerror = () => reject(all.error)
      }
    })
  })

/** 記録をすべて `records` に置き換える。 */
export const replaceRecords = (page: Page, records: StoredLoudness[]): Promise<void> =>
  page.evaluate(
    (values) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('splayer')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const database = request.result
          const transaction = database.transaction('loudness', 'readwrite')
          const store = transaction.objectStore('loudness')
          store.clear()
          for (const value of values) store.put(value)
          transaction.oncomplete = () => {
            database.close()
            resolve()
          }
          transaction.onerror = () => reject(transaction.error)
        }
      }),
    records,
  )

/** ファイルを開いて解析し、結果が保存されるまで待つ。 */
export async function analyzeOnce(page: Page, files: string | string[]): Promise<StoredLoudness[]> {
  await chooseFiles(page, files)
  await expectPlaying(page)
  await expect.poll(async () => (await readRecords(page)).length).toBeGreaterThan(0)
  return readRecords(page)
}
