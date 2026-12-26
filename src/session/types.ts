/** 実行中のデータの型。項目の意味と規則は specs/001-local-media-player/data-model.md に従う。 */

/** ファイルの4条件を配列にした JSON 文字列。 */
export type FileId = string

export type AudioTrackInfo = Readonly<{
  /** 対応形式だけに絞る前の、ファイル内での音声の順番(0始まり)。 */
  index: number
  codec: string
}>

export type LoudnessState =
  | Readonly<{ kind: 'pending' }>
  | Readonly<{ kind: 'analyzing'; progress: number }>
  | Readonly<{ kind: 'measured'; lufs: number }>
  | Readonly<{ kind: 'unmeasurable' }>
  | Readonly<{ kind: 'none' }>
  | Readonly<{ kind: 'unplayable'; codec: string }>
  | Readonly<{ kind: 'unavailable' }>
  | Readonly<{ kind: 'unsupported'; codec: string; sampleRate?: number; channels?: number }>
  | Readonly<{ kind: 'failed' }>

/** `empty` はセッションがない状態を指し、値としては持たない。 */
export type Phase = 'preparing' | 'blocked' | 'playing' | 'paused' | 'ended'

export type HoldState = Readonly<{ rate: number; wasPaused: boolean }>

export type HeatmapSegment = Readonly<{ start: number; end: number; value: number }>
export type Chapter = Readonly<{ start: number; end: number; title: string }>
export type StoryboardLayout = Readonly<{
  urls: readonly string[]
  columns: number
  rows: number
  /** 1秒あたりの場面の数。書かれていなければ `null`。 */
  fps: number | null
}>

export type Cue = Readonly<{ start: number; end: number; text: string }>

export type SubtitleTrack = Readonly<{
  fileName: string
  lang: string | null
  cues: readonly Cue[]
  order: number
  inputOrder: number
}>

export type StoryboardSheet = Readonly<{
  blob: Blob
  start: number
  duration: number
  url: string
  width: number
  height: number
}>

/** 1枚の画像に並ぶ場面の配置。決まらない項目は `null` とする。 */
export type StoryboardArrangement = Readonly<{
  columns: number | null
  rows: number | null
  frameDuration: number | null
}>

export type Storyboard = StoryboardArrangement &
  Readonly<{
    sheets: readonly StoryboardSheet[]
    inputOrder: number
  }>

export type Thumbnail = Readonly<{ blob: Blob; width: number; height: number }>

export type VideoData = Readonly<{
  heatmap: readonly HeatmapSegment[]
  chapters: readonly Chapter[]
  fps: number | null
  storyboardLayouts: readonly StoryboardLayout[]
  infoOrder: number | null
  subtitles: readonly SubtitleTrack[]
  thumbnail: Thumbnail | null
  storyboard: Storyboard | null
}>

/** 動画データを受け取る側に共通の項目。候補を受け入れると、同じ `id` のままセッションになる。 */
type Target = Readonly<{
  id: number
  file: File
  video: HTMLVideoElement
  data: VideoData
  pendingData: number
  nextInputOrder: number
}>

export type Candidate = Target

export type Session = Target &
  Readonly<{
    fileId: FileId | null
    track: AudioTrackInfo | null
    videoFps: number | null
    /** ファイルを調べて求めた長さ。`video.duration` が有限の値でない間だけ使う(research.md の R15)。 */
    measuredDuration: number | null
    loudness: LoudnessState
    selectedSubtitle: string | null
    phase: Phase
  }>

export type NoticeKind =
  | 'unsupported-codec'
  | 'unsupported-sample-rate'
  | 'unsupported-channels'
  | 'unavailable-webcodecs'
  | 'analysis-failed'
  | 'unplayable-audio'
  | 'unplayable-media'
  | 'playback-failed'
  | 'unreadable-data'
  | 'multiple-media'
  | 'no-media'

export type Notice = Readonly<{
  id: number
  kind: NoticeKind
  message: string
  detail: string | null
}>
