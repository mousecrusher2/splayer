import type { DataFile } from '@/metadata/load-data'
import { classify } from './classify'

/** 指定されたファイルの扱い(contracts/input-files.md の「2. 指定の扱い」)。 */
export type Selection =
  | Readonly<{ kind: 'switch'; media: File; data: readonly DataFile[] }>
  | Readonly<{ kind: 'add'; target: 'candidate' | 'session'; data: readonly DataFile[] }>
  | Readonly<{ kind: 'reject'; reason: 'multiple-media' | 'no-media' }>
  | Readonly<{ kind: 'ignore' }>

export function validateSelection(
  files: readonly File[],
  open: Readonly<{ candidate: boolean; session: boolean }>,
): Selection {
  const media: File[] = []
  const data: DataFile[] = []
  for (const file of files) {
    const kind = classify(file.name)
    if (kind === 'media') media.push(file)
    else if (kind !== 'ignored') data.push({ kind, file })
  }

  const infoCount = data.filter(({ kind }) => kind === 'info').length
  if (media.length > 1 || infoCount > 1) return { kind: 'reject', reason: 'multiple-media' }
  if (media[0]) return { kind: 'switch', media: media[0], data }
  if (data.length === 0) return { kind: 'ignore' }
  if (open.candidate) return { kind: 'add', target: 'candidate', data }
  if (open.session) return { kind: 'add', target: 'session', data }
  return { kind: 'reject', reason: 'no-media' }
}
