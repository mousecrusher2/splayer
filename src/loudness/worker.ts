import { analyze } from './analyze'
import { type Inspection, inspect } from './inspect'
import type { Failed, WorkerRequest, WorkerResponse } from './protocol'

/** 解析 Worker の入口。ファイルを1つ扱うごとに起動される(contracts/loudness-worker.md)。 */

const failed: Failed = { type: 'failed', reason: 'error' }
let inspection: Inspection | null = null

const respond = (response: WorkerResponse) => self.postMessage(response)

async function handle(request: WorkerRequest): Promise<WorkerResponse> {
  switch (request.type) {
    case 'inspect':
      inspection = await inspect(request)
      return inspection.response
    case 'measure-duration':
      return { type: 'duration', seconds: (await inspection?.measureDuration()) ?? null }
    case 'analyze':
      return inspection?.source
        ? analyze(inspection.source, (ratio) => respond({ type: 'progress', ratio }))
        : failed
  }
}

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  handle(data)
    .catch(() => failed)
    .then(respond)
}
