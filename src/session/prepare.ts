import { extensionOf } from '@/input/classify'
import { createFileId } from '@/input/file-id'
import type { LoudnessClient } from '@/loudness/client'
import type { Done, Failed } from '@/loudness/protocol'
import { readPosition } from '@/storage/positions'
import type { SessionContext } from './context'
import { type NoticeInput, notify } from './notices'
import { startPlayback } from './start'
import type { PlayerState } from './store'
import type { LoudnessState } from './types'

export type PrepareOptions = Readonly<{ createClient: () => LoudnessClient }>

type Outcome = Readonly<{
  loudness: LoudnessState
  notice?: NoticeInput
  /** 動画データの読み込みを待ってから始めるか(data-model.md の「再生開始の判断」)。 */
  waitsForData: boolean
}>

const uncorrected: Outcome = { loudness: { kind: 'none' }, waitsForData: false }

/** 条件を満たすまで待つ。セッションが先に終わったら、決まらないままにする。 */
function until({ store, signal }: SessionContext, condition: (state: PlayerState) => boolean): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (!condition(store.get())) return
      unsubscribe()
      resolve()
    }
    const unsubscribe = store.subscribe(check)
    signal.addEventListener('abort', unsubscribe, { once: true })
    check()
  })
}

function describeFailure({ reason, codec, sampleRate, channels }: Failed, file: File): Outcome {
  if (reason === 'no-webcodecs') {
    return {
      loudness: { kind: 'unavailable' },
      notice: { kind: 'unavailable-webcodecs' },
      waitsForData: false,
    }
  }
  if (reason === 'error') {
    return { loudness: { kind: 'failed' }, notice: { kind: 'analysis-failed' }, waitsForData: true }
  }
  const format = codec ?? extensionOf(file.name)
  const loudness: LoudnessState = { kind: 'unsupported', codec: format, sampleRate, channels }
  const describe = (): NoticeInput => {
    if (sampleRate !== undefined) return { kind: 'unsupported-sample-rate', codec: format, sampleRate }
    if (channels !== undefined) return { kind: 'unsupported-channels', codec: format, channels }
    return { kind: 'unsupported-codec', codec: format }
  }
  return { loudness, notice: describe(), waitsForData: true }
}

function describeResult(result: Done | Failed, file: File): Outcome {
  if (result.type === 'failed') return describeFailure(result, file)
  const { lufs } = result
  return {
    loudness: lufs === null ? { kind: 'unmeasurable' } : { kind: 'measured', lufs },
    waitsForData: true,
  }
}

async function loadPosition({ store, id }: SessionContext, file: File): Promise<number | null> {
  const fileId = await createFileId(file)
  store.updateSession(id, { fileId })
  return fileId === null ? null : readPosition(fileId)
}

/**
 * 補正量と位置を決めて、再生を始める。始める判断は、ここだけで行う(research.md の R14)。手順は
 * contracts/loudness-worker.md の「手順」に従う。
 */
export async function prepare(
  context: SessionContext,
  file: File,
  { createClient }: PrepareOptions,
): Promise<void> {
  const { store, id, video, signal } = context
  const client = createClient()
  signal.addEventListener('abort', client.terminate, { once: true })

  // 一度オプトアウトしたら、戻しても、このセッションでは解析しない(FR-038)。
  let optedOut = false
  const optOut = until(context, ({ settings }) => !settings.analyzeLoudness).then(() => {
    optedOut = true
  })

  const determineLoudness = async (): Promise<Outcome> => {
    const inspected = await client.inspect(file, video)
    if (inspected.type === 'failed') return optedOut ? uncorrected : describeFailure(inspected, file)
    const { track, unplayable, videoFps } = inspected
    store.updateSession(id, { track, videoFps })
    if (unplayable) {
      const { codec } = unplayable
      return {
        loudness: { kind: 'unplayable', codec },
        notice: { kind: 'unplayable-audio', codec },
        waitsForData: false,
      }
    }
    if (!track || optedOut) return uncorrected
    const analysis = client.analyze((progress) =>
      store.updateSession(id, { loudness: { kind: 'analyzing', progress } }),
    )
    const result = await Promise.race([analysis, optOut])
    return result ? describeResult(result, file) : uncorrected
  }

  const position = loadPosition(context, file)
  const { loudness, notice, waitsForData } = await determineLoudness()
  client.terminate()
  if (signal.aborted) return
  store.updateSession(id, { loudness })
  if (notice) notify(store, notice)
  if (waitsForData) {
    await Promise.race([until(context, () => store.session(id)?.pendingData === 0), optOut])
  }
  const seconds = await position
  if (!signal.aborted) await startPlayback(context, seconds)
}
