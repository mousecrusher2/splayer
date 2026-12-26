import type { FileId } from '@/session/types'

const blockSize = 65536

/** 照合する部分。3区間に分けられない大きさなら、全体を1回だけ読む(data-model.md の「FileId」)。 */
function matchedParts(file: File): Blob {
  const { size } = file
  if (size <= 3 * blockSize) return file
  const starts = [0, Math.floor((size - blockSize) / 2), size - blockSize]
  return new Blob(starts.map((start) => file.slice(start, start + blockSize)))
}

/** 同じファイルかどうかを見分ける識別子。作れなければ `null` を返す(FR-018)。 */
export async function createFileId(file: File): Promise<FileId | null> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', await matchedParts(file).arrayBuffer())
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    return JSON.stringify([file.name, file.size, file.lastModified, hex])
  } catch {
    return null
  }
}
