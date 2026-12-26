import type { AudioSource } from './analyze'
import type { Failed, Inspected, InspectRequest } from './protocol'

export type Inspection = Readonly<{
  response: Inspected | Failed
  /** `response.track` に当たる、解析の対象。 */
  source: AudioSource | null
}>

export async function inspect(_request: InspectRequest): Promise<Inspection> {
  throw new Error('未実装')
}
