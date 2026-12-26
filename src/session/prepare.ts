import type { LoudnessClient } from '@/loudness/client'
import type { SessionContext } from './context'

export type PrepareOptions = Readonly<{ createClient: () => LoudnessClient }>

export async function prepare(
  _context: SessionContext,
  _file: File,
  _options: PrepareOptions,
): Promise<void> {
  throw new Error('未実装')
}
