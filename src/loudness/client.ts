import { selectionRule, unplayableCodecs } from './playable'
import type { Done, Duration, Failed, Inspected, WorkerRequest, WorkerResponse } from './protocol'

/** ファイル1つを扱う解析 Worker。 */
export type LoudnessClient = Readonly<{
  inspect: (file: File, video: HTMLVideoElement) => Promise<Inspected | Failed>
  /** 直前に `inspect` したファイルの全体の長さ(秒)。分からなければ `null`。`analyze` と並行して待てる。 */
  measureDuration: () => Promise<number | null>
  /** 直前の `inspect` で決まった音声を解析する。 */
  analyze: (onProgress: (ratio: number) => void) => Promise<Done | Failed>
  /** 終了した後は、待っている結果も返らない。 */
  terminate: () => void
}>

const failed: Failed = { type: 'failed', reason: 'error' }

/** Worker を起動する。起動できない場合と途中で落ちた場合は、`failed` を受け取ったものとして扱う。 */
export function createLoudnessClient(startWorker: () => Worker): LoudnessClient {
  let receive: (response: Exclude<WorkerResponse, Duration>) => void = () => {}
  let receiveDuration: (seconds: number | null) => void = () => {}
  let worker: Worker | null = null

  const terminate = () => {
    receive = () => {}
    receiveDuration = () => {}
    worker?.terminate()
    worker = null
  }
  const crash = () => {
    const report = receive
    const reportDuration = receiveDuration
    terminate()
    report(failed)
    reportDuration(null)
  }

  try {
    worker = startWorker()
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === 'duration') receiveDuration(data.seconds)
      else receive(data)
    }
    worker.onerror = crash
    worker.onmessageerror = crash
  } catch {
    // 起動できなければ `worker` は `null` のままで、どの要求も失敗する。
  }

  /** 要求を1つ送り、途中の進み具合を除いた最初の返事を待つ。 */
  const request = <T extends WorkerResponse>(
    message: WorkerRequest,
    onProgress: (ratio: number) => void = () => {},
  ) =>
    new Promise<T | Failed>((resolve) => {
      if (!worker) {
        resolve(failed)
        return
      }
      receive = (response) => {
        if (response.type === 'progress') onProgress(response.ratio)
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 返事の種類は、要求の種類で決まる。
        else resolve(response as T | Failed)
      }
      worker.postMessage(message)
    })

  return {
    inspect: (file, video) =>
      request<Inspected>({
        type: 'inspect',
        file,
        rule: selectionRule(video),
        unplayable: unplayableCodecs(video),
      }),
    measureDuration: () =>
      new Promise((resolve) => {
        if (!worker) {
          resolve(null)
          return
        }
        receiveDuration = resolve
        worker.postMessage({ type: 'measure-duration' } satisfies WorkerRequest)
      }),
    analyze: (onProgress) => request<Done>({ type: 'analyze' }, onProgress),
    terminate,
  }
}
