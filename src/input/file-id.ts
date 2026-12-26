import type { FileId } from '@/session/types'

export function createFileId(_file: File): Promise<FileId | null> {
  throw new Error('未実装')
}
