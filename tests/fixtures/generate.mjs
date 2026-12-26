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
const h264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '15']
const vp9 = ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '200k', '-g', '15']
const aac = ['-c:a', 'aac', '-b:a', '96k']
const opus = ['-c:a', 'libopus', '-b:a', '64k']
const faststart = ['-movflags', '+faststart']

/**
 * ファイル名と作り方。配列なら ffmpeg の引数で、出力先は最後に加える。関数なら、出力先のパスを受け取って作る。
 * @type {Record<string, string[] | ((path: string) => Promise<void>)>}
 */
const recipes = {
  // 再生と操作の確認用。どれも -24 LUFS より小さく、補正されない。
  'video.mp4': [...video({ seconds: 20 }), ...tone({ seconds: 20 }), ...h264, ...aac, ...faststart],
  'other.webm': [...video({ seconds: 12 }), ...tone({ seconds: 12, frequency: 880 }), ...vp9, ...opus],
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
  'broken.mp4': (path) => writeFile(path, Buffer.from('これは動画ではありません。'.repeat(100))),
}

const hash = (recipe) => createHash('sha256').update(String(recipe)).digest('hex')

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
