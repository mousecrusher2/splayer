import { extensionOf } from '@/input/classify'
import { createFileId } from '@/input/file-id'
import type { LoudnessClient } from '@/loudness/client'
import type { Failed } from '@/loudness/protocol'
import { loudnessKey, readLoudness, writeLoudness } from '@/storage/loudness-cache'
import { readPosition } from '@/storage/positions'
import type { SessionContext } from './context'
import { type NoticeInput, notify } from './notices'
import { startPlayback } from './start'
import type { PlayerState } from './store'
import type { FileId, LoudnessState } from './types'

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

const describeLoudness = (lufs: number | null): LoudnessState =>
  lufs === null ? { kind: 'unmeasurable' } : { kind: 'measured', lufs }

async function identify({ store, id }: SessionContext, file: File): Promise<FileId | null> {
  const fileId = await createFileId(file)
  store.updateSession(id, { fileId })
  return fileId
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

  const identifying = identify(context, file)
  const position = identifying.then((fileId) => (fileId === null ? null : readPosition(fileId)))

  /** 長さが記録されていないファイルの長さを求める。時間がかかることがあるため、再生の開始は待たせない。 */
  const measureDuration = async () => {
    if (Number.isFinite(video.duration)) return
    store.updateSession(id, { measuredDuration: await client.measureDuration() })
  }
  let measuring = Promise.resolve()

  const determineLoudness = async (): Promise<Outcome> => {
    const inspected = await client.inspect(file, video)
    if (inspected.type === 'failed') return optedOut ? uncorrected : describeFailure(inspected, file)
    const { track, unplayable, videoFps } = inspected
    store.updateSession(id, { track, videoFps })
    measuring = measureDuration()
    if (unplayable) {
      const { codec } = unplayable
      return {
        loudness: { kind: 'unplayable', codec },
        notice: { kind: 'unplayable-audio', codec },
        waitsForData: false,
      }
    }
    if (!track) return uncorrected
    // 記録があれば、解析の機能と設定によらず使う(FR-017)。
    const fileId = await identifying
    const key = fileId === null ? null : loudnessKey(fileId, track)
    const record = key && (await readLoudness(key))
    if (record) return { loudness: describeLoudness(record.lufs), waitsForData: false }
    if (optedOut) return uncorrected
    const analysis = client.analyze((progress) => {
      // 長さを求め終えるまでは、オプトアウトした後も Worker が動いている。
      if (!optedOut) store.updateSession(id, { loudness: { kind: 'analyzing', progress } })
    })
    const result = await Promise.race([analysis, optOut])
    if (!result) return uncorrected
    if (result.type === 'failed') return describeFailure(result, file)
    // 保存に失敗しても、今回の補正には影響しない。
    if (key) void writeLoudness(key, result.lufs)
    return { loudness: describeLoudness(result.lufs), waitsForData: true }
  }

  const { loudness, notice, waitsForData } = await determineLoudness()
  void measuring.then(client.terminate)
  if (signal.aborted) return
  store.updateSession(id, { loudness })
  if (notice) notify(store, notice)
  if (waitsForData) {
    await Promise.race([until(context, () => store.session(id)?.pendingData === 0), optOut])
  }
  const seconds = await position
  if (!signal.aborted) await startPlayback(context, seconds)
}
