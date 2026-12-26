/** 画面に出す文と部品の名前(contracts/ui-operations.md の「5. 表示する文」)。E2E テストもここから読む。 */

const codecNames: Record<string, string> = {
  aac: 'AAC',
  ac3: 'AC-3',
  eac3: 'E-AC-3',
  alac: 'ALAC',
  flac: 'FLAC',
  mp3: 'MP3',
  opus: 'Opus',
  vorbis: 'Vorbis',
}

/** 表に載せる名前がある形式はその名前を、ほかは大文字にした値を示す。 */
function codecName(codec: string): string {
  return codecNames[codec] ?? (codec.startsWith('pcm-') ? 'PCM' : codec.toUpperCase())
}

function kilohertz(sampleRate: number): string {
  return `${Number((sampleRate / 1000).toFixed(3))} kHz`
}

const unsupported = (format: string) =>
  `この音声形式(${format})は解析できないため、音量を補正せずに再生します`

export const messages = {
  analyzing: (progress: number) => `音量を解析しています(${Math.floor(progress * 100)}%)`,
  unsupportedCodec: (codec: string) => unsupported(codecName(codec)),
  unsupportedSampleRate: (codec: string, sampleRate: number) =>
    unsupported(`${codecName(codec)}、${kilohertz(sampleRate)}`),
  unsupportedChannels: (codec: string, channels: number) =>
    unsupported(`${codecName(codec)}、${channels}チャンネル`),
  unavailableWebCodecs: 'このブラウザは音量の解析に対応していないため、補正せずに再生します',
  analysisFailed: '音量を解析できなかったため、補正せずに再生します',
  unplayableAudio: (codec: string) => `この動画の音声(${codecName(codec)})は、このブラウザでは再生されません`,
  unplayableMedia: (fileName: string) => `「${fileName}」は、このブラウザでは再生できません`,
  playbackFailed: (fileName: string) =>
    `「${fileName}」を再生できなくなりました。もう一度ファイルを指定してください`,
  unreadableData: (fileName: string) => `「${fileName}」を読み取れませんでした`,
  multipleMedia: '一度に開けるのは動画1本分です。メディアファイルと .info.json は1つずつ指定してください',
  noMedia: '動画または音声のファイルも指定してください',
} as const

export const labels = {
  empty: 'ファイルを選択するか、ここにドロップしてください',
  openFile: 'ファイルを開く',
  play: '再生',
  pause: '一時停止',
  seekBar: 'シークバー',
  volume: '音量',
  mute: 'ミュート',
  unmute: 'ミュート解除',
  rate: '再生速度',
  captions: '字幕',
  captionsOff: 'オフ',
  unknownLanguage: '言語不明',
  chapters: 'チャプター',
  settings: '設定',
  analyzeLoudness: '音量の解析',
  doubleTapSeconds: 'ダブルタップで移動する秒数',
  decreaseSeconds: '秒数を減らす',
  increaseSeconds: '秒数を増やす',
  fullscreen: '全画面',
  exitFullscreen: '全画面を終了',
  keyHelp: 'キー操作の一覧',
  close: '閉じる',
  controls: '操作部',
} as const

/** キー操作の一覧に示す動作(FR-019)。 */
export const keyDescriptions = {
  space: '短く押すと再生 / 一時停止、押し続けている間は2倍速',
  togglePlay: '再生 / 一時停止',
  seek5: '5秒戻る / 5秒進む',
  seek10: '10秒戻る / 10秒進む',
  chapter: '前のチャプター / 次のチャプター',
  start: '先頭に移動',
  tenths: '全体の 10%〜90% の位置に移動',
  startAndEnd: '先頭に移動 / 末尾に移動',
  stepFrame: '一時停止中に1フレーム戻る / 1フレーム進む',
  stepRate: '再生速度を下げる / 上げる',
  stepVolume: '音量を上げる / 下げる',
  toggleMute: 'ミュートの切り替え',
  toggleCaptions: '字幕の表示の切り替え',
  toggleFullscreen: '全画面の切り替え',
  escape: '全画面を終了。全画面でなければ、開いているメニューや一覧を閉じる',
  showKeyHelp: 'キー操作の一覧を表示',
} as const

export const formatRate = (rate: number) => `${rate}倍`
/** 同じ言語の字幕を、ファイル名で見分ける。 */
export const formatSameName = (name: string, fileName: string) => `${name}(${fileName})`
export const formatSeconds = (seconds: number) => `${seconds}秒`
