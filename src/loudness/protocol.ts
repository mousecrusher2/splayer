/** 画面側と解析 Worker のやり取り。中止の要求はなく、中止するときは Worker を終了する。 */

export type AudioTrackInfo = Readonly<{
  /** 対応形式だけに絞る前の、ファイル内での音声の順番(0始まり)。 */
  index: number
  codec: string
}>

/** ブラウザが最初に再生する音声の求め方(research.md の R5)。`nativeIndex` は、ブラウザに直接確かめた結果。 */
export type SelectionRule = 'chromium' | 'first-supported' | Readonly<{ nativeIndex: number | null }>

/** MP4/MOV と、それ以外のコンテナで、ブラウザが再生できないと答えた音声のコーデック。 */
export type UnplayableCodecs = Readonly<{ mp4: readonly string[]; other: readonly string[] }>

export type InspectRequest = Readonly<{
  type: 'inspect'
  file: File
  rule: SelectionRule
  unplayable: UnplayableCodecs
}>
export type MeasureDurationRequest = Readonly<{ type: 'measure-duration' }>
export type AnalyzeRequest = Readonly<{ type: 'analyze' }>
export type WorkerRequest = InspectRequest | MeasureDurationRequest | AnalyzeRequest

export type Inspected = Readonly<{
  type: 'inspected'
  /** ブラウザが再生する音声。なければ `null`。 */
  track: AudioTrackInfo | null
  videoFps: number | null
}>
/** ファイル全体の長さ(秒)。分からなければ `null`。 */
export type Duration = Readonly<{ type: 'duration'; seconds: number | null }>
export type Progress = Readonly<{ type: 'progress'; ratio: number }>
export type Done = Readonly<{ type: 'done'; lufs: number | null }>
export type Failed = Readonly<{
  type: 'failed'
  reason: 'no-webcodecs' | 'unsupported' | 'error'
  codec?: string
  sampleRate?: number
  channels?: number
}>
export type WorkerResponse = Inspected | Duration | Progress | Done | Failed
