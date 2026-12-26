import type { AudioTrackInfo } from '@/session/types'

/** 画面側と解析 Worker のやり取り(contracts/loudness-worker.md)。 */

/** ブラウザが最初に再生する音声の求め方(research.md の R5)。`nativeIndex` は、ブラウザに直接確かめた結果。 */
export type SelectionRule = 'chromium' | 'first-supported' | Readonly<{ nativeIndex: number | null }>

/** MP4/MOV と、それ以外のコンテナで再生できる音声のコーデック。 */
export type PlayableCodecs = Readonly<{ mp4: readonly string[]; other: readonly string[] }>

export type InspectRequest = Readonly<{
  type: 'inspect'
  file: File
  rule: SelectionRule
  playable: PlayableCodecs
}>
export type MeasureDurationRequest = Readonly<{ type: 'measure-duration' }>
export type AnalyzeRequest = Readonly<{ type: 'analyze' }>
export type WorkerRequest = InspectRequest | MeasureDurationRequest | AnalyzeRequest

/** 音声の選択の結果。どちらも `null` なら、音声が入っていない。 */
export type TrackSelection =
  | Readonly<{ track: AudioTrackInfo; unplayable: null }>
  | Readonly<{ track: null; unplayable: Readonly<{ codec: string }> | null }>

export type Inspected = Readonly<{ type: 'inspected'; videoFps: number | null }> & TrackSelection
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
