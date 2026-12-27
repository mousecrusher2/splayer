/** 実行中のデータの型。時刻と長さの単位は秒とする。 */

/** ファイルの4条件を配列にした JSON 文字列。 */
export type FileId = string

export type AudioTrackInfo = Readonly<{
  /** 対応形式だけに絞る前の、ファイル内での音声の順番(0始まり)。 */
  index: number
  codec: string
}>

/** `measured` のほかは補正しない。再生を始めた後は変えない。 */
export type LoudnessState =
  | Readonly<{ kind: 'pending' }>
  | Readonly<{ kind: 'analyzing'; progress: number }>
  | Readonly<{ kind: 'measured'; lufs: number }>
  /** 解析は終わったが、無音などで値が定まらない。 */
  | Readonly<{ kind: 'unmeasurable' }>
  /** 再生される音声がないか、オプトアウト中で記録もない。 */
  | Readonly<{ kind: 'none' }>
  /** WebCodecs がなく、解析できない。 */
  | Readonly<{ kind: 'unavailable' }>
  | Readonly<{ kind: 'unsupported'; codec: string; sampleRate?: number; channels?: number }>
  | Readonly<{ kind: 'failed' }>

/** `empty` はセッションがない状態を指し、値としては持たない。 */
export type Phase = 'preparing' | 'blocked' | 'playing' | 'paused' | 'ended'

/** 長押しを始める前の速度と、一時停止中だったか。離したときに戻す。 */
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
  /** 拡張子を含むファイル名。セッションの中で字幕を見分けるのに使う。 */
  fileName: string
  /** BCP 47 の言語タグ。分からなければ `null`。 */
  lang: string | null
  cues: readonly Cue[]
  /** この名前の字幕を最初に読み込めた順番。同名の字幕で置き換えても変えない。 */
  order: number
  /** 指定された順番。同名の字幕は、これが大きいものを残す。 */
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
  /** 使っている `.info.json` が指定された順番。なければ `null`。 */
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
  /** 読み込み中の動画データのファイル数。 */
  pendingData: number
  /** 次に指定された動画データに割り当てる番号。読み込みの完了順によらず、後の指定を優先するために使う。 */
  nextInputOrder: number
}>

export type Candidate = Target

export type Session = Target &
  Readonly<{
    /** 計算できるまでと、計算できなかったときは `null`。 */
    fileId: FileId | null
    /** ブラウザが最初に再生する音声。確定するまでと、再生される音声がないときは `null`。 */
    track: AudioTrackInfo | null
    /** 動画本体から求めたフレームレート。求められなければ `null` とし、`VideoData.fps` を使う。 */
    videoFps: number | null
    /** ファイルを調べて求めた長さ。`video.duration` が有限の値でない間だけ使う(research.md の R15)。 */
    measuredDuration: number | null
    loudness: LoudnessState
    /** この動画で利用者が選んだ字幕の `fileName`。選ぶまで `null`。 */
    selectedSubtitle: string | null
    phase: Phase
  }>

export type NoticeKind =
  | 'unsupported-codec'
  | 'unsupported-sample-rate'
  | 'unsupported-channels'
  | 'unavailable-webcodecs'
  | 'analysis-failed'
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
