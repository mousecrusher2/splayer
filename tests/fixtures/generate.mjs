// テスト用のメディアを ffmpeg で作る。出力は Git に含めない(tests/fixtures/generated/)。
// 作り方を変えたものだけを作り直すよう、作り方のハッシュを manifest.json に残す。
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const output = fileURLToPath(new URL('./generated/', import.meta.url))
const manifestPath = `${output}manifest.json`

const ffmpeg = (args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args])

/** 映像と音声の合成信号。`seconds` と `size` 以外は、見分けやすさのための既定値。 */
const video = ({ seconds, size = '320x180', rate = 30 }) => [
  ...['-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=${rate}:duration=${seconds}`],
]
const tone = ({ seconds, frequency = 440, volume = 0.02 }) => [
  ...[
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${frequency}:sample_rate=48000:duration=${seconds},volume=${volume}`,
  ],
]
/** チャンネルごとの `[周波数, 振幅]` から、大きさの分かっている音を作る。両チャンネル同じなら、振幅の dB がほぼ LUFS になる。 */
const signal = ({ seconds, channels, rate = 48000, layout }) => {
  const expressions = channels.map(([frequency, amplitude]) => `${amplitude}*sin(2*PI*${frequency}*t)`)
  const channelLayout = layout ? `:channel_layout=${layout}` : ''
  return [
    ...['-f', 'lavfi', '-i'],
    `aevalsrc=exprs='${expressions.join('|')}':sample_rate=${rate}:duration=${seconds}${channelLayout}`,
  ]
}
const stereo = (frequency, amplitude) => [
  [frequency, amplitude],
  [frequency, amplitude],
]
const h264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '15']
const vp9 = ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '200k', '-g', '15']
const aac = ['-c:a', 'aac', '-b:a', '96k']
const opus = ['-c:a', 'libopus', '-b:a', '64k']
const ac3 = ['-c:a', 'ac3', '-b:a', '192k']
const roundTo16 = ['-af', 'aformat=sample_fmts=s16']
const faststart = ['-movflags', '+faststart']

/** `tkhd` の有効フラグを、トラックの順に書き換える。ffmpeg では作れない組み合わせを作るため(research.md の R5)。 */
async function setTrackEnabled(path, enabled) {
  const bytes = await readFile(path)
  let offset = 0
  for (const value of enabled) {
    offset = bytes.indexOf('tkhd', offset, 'latin1')
    if (offset < 0) throw new Error(`${path} のトラックの数が足りません`)
    // 種類の4文字の後に、版の1バイトとフラグの3バイトが並ぶ。
    const flags = offset + 7
    bytes[flags] = value ? bytes[flags] | 1 : bytes[flags] & ~1
    offset += 4
  }
  await writeFile(path, bytes)
}

/** 音程と大きさの異なる2音声。1番目は 400 Hz、2番目は 1000 Hz。 */
const firstAudio = { frequency: 400, amplitude: 0.35 }
const secondAudio = { frequency: 1000, amplitude: 0.15 }
const twoAudioInputs = (seconds) => [
  ...video({ seconds }),
  ...signal({ seconds, channels: stereo(firstAudio.frequency, firstAudio.amplitude) }),
  ...signal({ seconds, channels: stereo(secondAudio.frequency, secondAudio.amplitude) }),
  ...['-map', '0:v', '-map', '1:a', '-map', '2:a'],
]

/** 2音声の MP4。`enabled` は、映像、1番目の音声、2番目の音声の順の有効フラグ。 */
const twoAudioMp4 = (codecs, enabled) => async (path) => {
  await ffmpeg([...twoAudioInputs(8), ...h264, ...codecs, ...faststart, path])
  await setTrackEnabled(path, enabled)
}
const ac3First = ['-c:a:0', 'ac3', '-b:a:0', '192k', '-c:a:1', 'aac', '-b:a:1', '96k']
const aacFirst = ['-c:a:0', 'aac', '-b:a:0', '96k', '-c:a:1', 'ac3', '-b:a:1', '192k']

/**
 * 指定した形式の音声を持つ動画。1000 Hz の大きな音なので、鳴って解析できれば補正される。ffmpeg は、8秒以上の
 * Vorbis を MP4 に書き込めない。
 */
const loudVideo = (codec) => [
  ...video({ seconds: 6 }),
  ...signal({ seconds: 6, channels: stereo(1000, 0.3) }),
  ...h264,
  ...['-c:a', codec],
]

/** 番号を表す帯の数。tests/e2e/frame-number.ts と揃える。 */
const frameBits = 16
/**
 * フレーム番号を焼き込んだ映像。画面を縦に区切った帯の左から順に、番号の2進数の下の桁を白(1)と黒(0)で表す。
 * Firefox が復号できるよう、高さは 64 px 以上にする(research.md の R10)。
 */
const numbered = ({ seconds, rate, filters = [] }) => {
  const width = 16
  const bars = Array.from(
    { length: frameBits },
    (_, bit) => `drawbox=x=${bit * width}:w=${width}:h=ih:t=fill:color=white:enable='bitand(n,${2 ** bit})'`,
  )
  const source = `color=black:size=${frameBits * width}x64:rate=${rate}:duration=${seconds}`
  return ['-f', 'lavfi', '-i', [source, ...bars, ...filters].join(',')]
}

/** Windows の Media Foundation で HE-AAC を作る。ADTS を経ると、MP4 のメタデータの周波数が復号後の半分になる。 */
async function heAac(path) {
  const adts = `${path}.aac`
  const input = signal({ seconds: 10, channels: stereo(440, 0.3), rate: 44100 })
  await ffmpeg([...input, '-c:a', 'aac_mf', '-profile:a', '4', '-b:a', '48k', '-f', 'adts', adts])
  await ffmpeg(['-i', adts, '-c', 'copy', ...faststart, path])
  await rm(adts)
}

/** 30分の音声。大きさが変わり続け、ゲートも働く。 */
const longAudio = [
  ...['-f', 'lavfi', '-i'],
  "aevalsrc=exprs='0.4*sin(2*PI*330*t)*(0.55+0.45*sin(2*PI*t/47))*gt(mod(t,61),4)|0.35*sin(2*PI*523*t)*(0.55+0.45*cos(2*PI*t/31))*gt(mod(t,61),4)':sample_rate=48000:duration=1800",
]

/**
 * ファイル名と作り方。配列なら ffmpeg の引数で、出力先は最後に加える。関数なら、出力先のパスを受け取って作る。
 * @type {Record<string, string[] | ((path: string) => Promise<void>)>}
 */
const recipes = {
  // 再生と操作の確認用。どれも -24 LUFS より小さく、補正されない。
  'video.mp4': [...video({ seconds: 20 }), ...tone({ seconds: 20 }), ...h264, ...aac, ...faststart],
  'other.webm': [...video({ seconds: 12 }), ...tone({ seconds: 12, frequency: 880 }), ...vp9, ...opus],
  // 長さが記録されていない録画(T162)。
  'no-duration.webm': [
    ...video({ seconds: 12 }),
    ...tone({ seconds: 12, frequency: 880 }),
    ...vp9,
    ...opus,
    ...['-live', '1'],
  ],
  'short.mp4': [...video({ seconds: 3 }), ...tone({ seconds: 3 }), ...h264, ...aac, ...faststart],
  // 画面(16:9)と縦横比が異なり、全画面で上下または左右に余白ができる。
  'wide.mp4': [
    ...video({ seconds: 10, size: '420x180' }),
    ...tone({ seconds: 10 }),
    ...h264,
    ...aac,
    ...faststart,
  ],
  'tall.mp4': [
    ...video({ seconds: 10, size: '180x320' }),
    ...tone({ seconds: 10 }),
    ...h264,
    ...aac,
    ...faststart,
  ],
  'audio.m4a': [...tone({ seconds: 12 }), ...aac, ...faststart],
  // どのブラウザも再生できない。
  'alac.m4a': [...tone({ seconds: 3 }), '-c:a', 'alac'],
  // ラウドネスの確認用(T045)。
  'loud.mp4': [
    ...video({ seconds: 12 }),
    ...signal({ seconds: 12, channels: stereo(1000, 0.3) }),
    ...h264,
    ...aac,
    ...faststart,
  ],
  'quiet.mp4': [
    ...video({ seconds: 12 }),
    ...signal({ seconds: 12, channels: stereo(1000, 0.03) }),
    ...h264,
    ...aac,
    ...faststart,
  ],
  'silent.mp4': [
    ...video({ seconds: 8 }),
    ...signal({ seconds: 8, channels: stereo(1000, 0) }),
    ...h264,
    ...aac,
    ...faststart,
  ],
  'no-audio.mp4': [...video({ seconds: 8 }), ...h264, ...faststart],
  // チャンネルごとに信号が異なり、並びを取り違えると測定値が変わる。
  'surround-5.0.m4a': [
    ...signal({
      seconds: 10,
      layout: '5.0',
      channels: [
        [300, 0.05],
        [400, 0.1],
        [500, 0.15],
        [600, 0.2],
        [700, 0.25],
      ],
    }),
    ...['-c:a', 'aac', '-b:a', '320k'],
    ...faststart,
  ],
  'surround-5.1.m4a': [
    ...signal({
      seconds: 10,
      layout: '5.1',
      channels: [
        [300, 0.05],
        [400, 0.1],
        [500, 0.15],
        [60, 0.4],
        [600, 0.2],
        [700, 0.25],
      ],
    }),
    ...['-c:a', 'aac', '-b:a', '384k'],
    ...faststart,
  ],
  'surround-7.1.flac': [
    ...signal({
      seconds: 6,
      layout: '7.1',
      channels: Array.from({ length: 8 }, (_, i) => [300 + i * 100, 0.2]),
    }),
    ...['-c:a', 'flac'],
  ],
  'rate-37800.flac': [
    ...signal({ seconds: 6, rate: 37800, channels: stereo(1000, 0.3) }),
    ...['-c:a', 'flac'],
  ],
  'he-aac.m4a': heAac,
  // 単体の音声ファイル(T145)。
  'loud.mp3': [
    ...signal({ seconds: 8, channels: stereo(1000, 0.3) }),
    ...['-c:a', 'libmp3lame', '-b:a', '192k'],
  ],
  'loud.flac': [...signal({ seconds: 8, channels: stereo(1000, 0.3) }), ...['-c:a', 'flac']],
  // 同じ音の、16ビットと24ビットの WAV(T160)。24ビットも、16ビットに丸めた後の値にする。
  'loud-s16.wav': [...signal({ seconds: 8, channels: stereo(1000, 0.3) }), ...roundTo16, '-c:a', 'pcm_s16le'],
  'loud-s24.wav': [...signal({ seconds: 8, channels: stereo(1000, 0.3) }), ...roundTo16, '-c:a', 'pcm_s24le'],
  // Firefox の復号器は、最初に長さ0の音声を返す(T161)。
  'loud.ogg': [
    ...signal({ seconds: 8, channels: stereo(1000, 0.3) }),
    ...['-c:a', 'libvorbis', '-b:a', '192k'],
  ],
  'loud-s32.wav': [...signal({ seconds: 8, channels: stereo(1000, 0.3) }), '-c:a', 'pcm_s32le'],
  'loud-f32.wav': [...signal({ seconds: 8, channels: stereo(1000, 0.3) }), '-c:a', 'pcm_f32le'],
  // Mediabunny は、この音声を見つけられない(T165)。
  'loud-flac.ogg': [...signal({ seconds: 8, channels: stereo(1000, 0.3) }), '-c:a', 'flac'],
  'long.webm': [...longAudio, ...['-c:a', 'libopus', '-b:a', '96k', '-application', 'lowdelay']],
  // フレームレートの確認用。最後の 13 fps は、標準の値にない。
  'fps-23.976.webm': [
    ...video({ seconds: 10, rate: '24000/1001' }),
    ...tone({ seconds: 10 }),
    ...vp9,
    ...opus,
  ],
  'fps-29.97.mp4': [...video({ seconds: 10, rate: '30000/1001' }), ...tone({ seconds: 10 }), ...h264, ...aac],
  'fps-13.mp4': [...video({ seconds: 10, rate: 13 }), ...tone({ seconds: 10 }), ...h264, ...aac],
  // フレーム送りの確認用(T075)。
  'frames-23.976.webm': [
    ...numbered({ seconds: 1800, rate: '24000/1001' }),
    ...tone({ seconds: 1800 }),
    ...vp9,
    ...['-cpu-used', '8', '-row-mt', '1', '-g', '240'],
    ...['-c:a', 'libopus', '-b:a', '16k'],
  ],
  'frames-29.97.mp4': [
    ...numbered({ seconds: 20, rate: '30000/1001' }),
    ...tone({ seconds: 20 }),
    ...h264,
    ...aac,
    ...faststart,
  ],
  'frames-60.webm': [...numbered({ seconds: 20, rate: 60 }), ...tone({ seconds: 20 }), ...vp9, ...opus],
  'frames-offset.mp4': [
    ...numbered({ seconds: 20, rate: '30000/1001' }),
    ...tone({ seconds: 20 }),
    ...h264,
    // 入力の側でずらすと、ffmpeg が開始を 0 に揃える。
    ...['-vf', 'settb=1/30000,setpts=PTS+360'],
    // エンコーダーの時間の単位が粗いと、12 ms のずれが丸められて消える。
    ...['-fps_mode', 'passthrough', '-enc_time_base', '1/30000', '-video_track_timescale', '30000'],
    ...aac,
    ...faststart,
  ],
  // 60 番のフレームが5秒続く。
  'frames-variable.webm': [
    ...numbered({ seconds: 8, rate: 30, filters: ["setpts='(N+gt(N,60)*149)/30/TB'"] }),
    ...tone({ seconds: 13 }),
    ...['-fps_mode', 'vfr'],
    ...vp9,
    ...opus,
  ],
  // 音声の選択の確認用(T046)。名前は、有効にした音声を表す。
  'two-first.mp4': twoAudioMp4(aac, [true, true, false]),
  'two-second.mp4': twoAudioMp4(aac, [true, false, true]),
  'two-video-only.mp4': twoAudioMp4(aac, [true, false, false]),
  'two-none.mp4': twoAudioMp4(aac, [false, false, false]),
  'two.webm': [...twoAudioInputs(8), ...vp9, ...opus],
  'ac3-on-aac-off.mp4': twoAudioMp4(ac3First, [true, true, false]),
  'aac-on-ac3-off.mp4': twoAudioMp4(aacFirst, [true, true, false]),
  'ac3-aac.mkv': [...twoAudioInputs(8), ...h264, ...ac3First],
  'ac3-only.mp4': [
    ...video({ seconds: 8 }),
    ...signal({ seconds: 8, channels: stereo(1000, 0.3) }),
    ...h264,
    ...ac3,
    ...faststart,
  ],
  // `canPlayType` の答えだけでは、鳴るかどうかが分からない形式(T164、T166)。
  'alaw.mov': loudVideo('pcm_alaw'),
  'ulaw.mov': loudVideo('pcm_mulaw'),
  'pcm-u8.mov': loudVideo('pcm_u8'),
  'pcm-s32be.mov': loudVideo('pcm_s32be'),
  'vorbis.mov': loudVideo('libvorbis'),
  'pcm-s32be.mp4': loudVideo('pcm_s32be'),
  'vorbis.mp4': loudVideo('libvorbis'),
  'alaw.mkv': loudVideo('pcm_alaw'),
  'ulaw.mkv': loudVideo('pcm_mulaw'),
  'mp2.mkv': loudVideo('mp2'),
  'pcm-u8.mkv': loudVideo('pcm_u8'),
  'pcm-s16.mkv': loudVideo('pcm_s16le'),
  'pcm-s16be.mkv': loudVideo('pcm_s16be'),
  'pcm-s24.mkv': loudVideo('pcm_s24le'),
  'pcm-s24be.mkv': loudVideo('pcm_s24be'),
  'pcm-s32.mkv': loudVideo('pcm_s32le'),
  'pcm-f32.mkv': loudVideo('pcm_f32le'),
  'pcm-f64.mkv': loudVideo('pcm_f64le'),
  'broken.mp4': (path) => writeFile(path, Buffer.from('これは動画ではありません。'.repeat(100))),
}

const source = await readFile(fileURLToPath(import.meta.url), 'utf8')
/** 関数の作り方は引数が文字列に表れないため、このファイル全体が変わったら作り直す。 */
const hash = (recipe) =>
  createHash('sha256')
    .update(typeof recipe === 'function' ? source : recipe.join('\0'))
    .digest('hex')

async function generate() {
  await mkdir(output, { recursive: true })
  const previous = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : {}
  const current = (name) => previous[name] === hash(recipes[name]) && existsSync(output + name)
  const names = Object.keys(recipes)
  const done = Object.fromEntries(names.filter(current).map((name) => [name, previous[name]]))
  const queue = names.filter((name) => !current(name))
  const errors = []

  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      // 途中で失敗したものを完成品とみなさないよう、できてから名前を付ける。
      const partial = `${output}partial-${name}`
      const recipe = recipes[name]
      try {
        await (typeof recipe === 'function' ? recipe(partial) : ffmpeg([...recipe, partial]))
        await rename(partial, output + name)
        done[name] = hash(recipe)
        console.log(name)
      } catch (error) {
        await rm(partial, { force: true })
        errors.push(`${name}: ${error.message}`)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(2, Math.floor(availableParallelism() / 3)) }, worker))
  await writeFile(manifestPath, `${JSON.stringify(done, null, 2)}\n`)
  if (errors.length > 0) throw new Error(errors.join('\n'))
}

await generate()
