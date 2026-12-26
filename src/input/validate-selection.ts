import type { DataFile } from '@/metadata/load-data'

/** 指定されたファイルの扱い(contracts/input-files.md の「2. 指定の扱い」)。 */
export type Selection =
  | Readonly<{ kind: 'switch'; media: File; data: readonly DataFile[] }>
  | Readonly<{ kind: 'add'; target: 'candidate' | 'session'; data: readonly DataFile[] }>
  | Readonly<{ kind: 'reject'; reason: 'multiple-media' | 'no-media' }>
  | Readonly<{ kind: 'ignore' }>

export function validateSelection(
  _files: readonly File[],
  _open: Readonly<{ candidate: boolean; session: boolean }>,
): Selection {
  throw new Error('未実装')
}
