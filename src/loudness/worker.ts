import { type AudioSource, analyze } from './analyze'
import { inspect } from './inspect'
import type { Failed, WorkerRequest, WorkerResponse } from './protocol'

/** 解析 Worker の入口。ファイルを1つ扱うごとに起動される(contracts/loudness-worker.md)。 */

const failed: Failed = { type: 'failed', reason: 'error' }
let source: AudioSource | null = null

const respond = (response: WorkerResponse) => self.postMessage(response)

async function handle(request: WorkerRequest): Promise<WorkerResponse> {
  if (request.type === 'inspect') {
    const inspection = await inspect(request)
    source = inspection.source
    return inspection.response
  }
  return source ? analyze(source, (ratio) => respond({ type: 'progress', ratio })) : failed
}

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  handle(data)
    .catch(() => failed)
    .then(respond)
}
