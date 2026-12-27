import type { Page } from '@playwright/test'
import { analyzeOnce } from './cache-support'
import { amplitudeAt, gainFor, observePlayback, recordedChannels, workerRequests } from './loudness-support'
import {
  chooseFiles,
  expect,
  expectPlaying,
  media,
  messages,
  notice,
  openApp,
  playback,
  test,
} from './support'

/** 素材の2音声(tests/fixtures/generate.mjs)。大きさは、ffmpeg の `ebur128` で測った値。 */
const tracks = [
  { frequency: 400, lufs: -9.8 },
  { frequency: 1000, lufs: -16.5 },
]
type Browser = 'chrome' | 'edge' | 'firefox'
/** 鳴る音声の番号。`null` は、どの音声も再生されないことを表す(research.md の R5)。 */
const expected: Record<string, Record<Browser, number | null>> = {
  'two-first.mp4': { chrome: 0, edge: 0, firefox: 0 },
  'two-second.mp4': { chrome: 1, edge: 1, firefox: 0 },
  'two-video-only.mp4': { chrome: null, edge: null, firefox: 0 },
  'two-none.mp4': { chrome: 0, edge: 0, firefox: 0 },
  'two.webm': { chrome: 0, edge: 0, firefox: 0 },
  'aac-on-ac3-off.mp4': { chrome: 0, edge: 0, firefox: 0 },
}

test.beforeEach(async ({ page }) => {
  await observePlayback(page)
  await openApp(page)
})

/** アプリを通さない素の `<video>` で再生し、実際に鳴る音声の番号を音程から調べる。 */
async function playRaw(page: Page, path: string): Promise<number | null> {
  const input = await page.evaluateHandle(() => {
    const element = document.createElement('input')
    element.type = 'file'
    element.hidden = true
    document.body.append(element)
    return element
  })
  await input.setInputFiles(path)
  await input.evaluate(async (element) => {
    const file = element.files?.[0]
    element.remove()
    if (!file) throw new Error('ファイルがありません')
    const video = document.createElement('video')
    video.id = 'raw'
    video.src = URL.createObjectURL(file)
    document.body.append(video)
    window.recordNext(2)
    await video.play()
  })
  await page.waitForFunction(() => {
    const video = document.querySelector<HTMLVideoElement>('#raw')
    return (video?.currentTime ?? 0) > 2 && window.recording.blocks.length * 4096 > 48000
  })
  const silent = await page.evaluate(() =>
    window.recording.blocks.every((block) => block.every((channel) => channel.every((value) => value === 0))),
  )
  if (silent) return null
  const [left] = await recordedChannels(page, 1)
  const amplitudes = tracks.map(({ frequency }) => amplitudeAt(left ?? new Float32Array(), frequency))
  const index = (amplitudes[0] ?? 0) > (amplitudes[1] ?? 0) ? 0 : 1
  // もう一方の音声は混ざっていない。
  expect((amplitudes[1 - index] ?? 1) / (amplitudes[index] ?? 0)).toBeLessThan(0.01)
  return index
}

/** アプリで開き、補正量から、解析した音声の番号を求める。 */
async function openInApp(page: Page, name: string): Promise<number | null> {
  await page.reload()
  await chooseFiles(page, media(name))
  await expectPlaying(page)
  const volume = (await playback(page))?.volume ?? Number.NaN
  const requests = await workerRequests(page)
  if (!requests.includes('analyze')) {
    expect(volume).toBe(1)
    return null
  }
  const index = tracks.findIndex(({ lufs }) => Math.abs(volume - gainFor(lufs)) < 0.01)
  expect(index).toBeGreaterThanOrEqual(0)
  return index
}

for (const [name, byBrowser] of Object.entries(expected)) {
  test(`US2-8: ${name} で、実際に鳴る音声の大きさに基づいて補正する`, async ({ page }, testInfo) => {
    const index = byBrowser[testInfo.project.name as Browser]
    expect(await playRaw(page, media(name))).toBe(index)
    expect(await openInApp(page, name)).toBe(index)
    await expect(page.getByTestId('notice')).toHaveCount(0)
  })
}

test('US2-8: 再生できない形式の音声が先に入っていても、実際に鳴る音声を解析する', async ({ page }) => {
  const index = await playRaw(page, media('ac3-aac.mkv'))
  expect(index).not.toBeNull()
  expect(await openInApp(page, 'ac3-aac.mkv')).toBe(index)
})

/** `canPlayType` では鳴るかどうかを確かめられない形式と、補正できるか。できなければ、通知に示す形式。 */
const formats: Record<string, 'corrected' | Readonly<{ unsupported: string }>> = {
  'alaw.mov': 'corrected',
  'ulaw.mov': 'corrected',
  'pcm-u8.mov': 'corrected',
  'vorbis.mov': { unsupported: 'vorbis' },
  'vorbis.mp4': 'corrected',
  'alaw.mkv': 'corrected',
  'ulaw.mkv': 'corrected',
  'pcm-u8.mkv': 'corrected',
  'pcm-s16.mkv': 'corrected',
  'pcm-s24.mkv': 'corrected',
  'pcm-s32.mkv': 'corrected',
  'pcm-f32.mkv': 'corrected',
  'loud-s32.wav': 'corrected',
  'loud-f32.wav': 'corrected',
}

for (const [name, result] of Object.entries(formats)) {
  test(`FR-010、FR-015: ${name} の音声が鳴るなら、補正するか、補正されないことを伝える`, async ({ page }) => {
    const isPlayed = (await playRaw(page, media(name))) !== null
    test.skip(!isPlayed, 'このブラウザが再生に対応しない形式の扱いは、規定しない')

    await page.reload()
    await chooseFiles(page, media(name))
    await expectPlaying(page)
    expect(await workerRequests(page)).toEqual(['inspect', 'analyze'])
    const volume = (await playback(page))?.volume
    if (result === 'corrected') {
      expect(volume).toBeCloseTo(gainFor(20 * Math.log10(0.3)), 2)
      await expect(page.getByTestId('notice')).toHaveCount(0)
      return
    }
    expect(volume).toBe(1)
    await expect(notice(page, messages.unsupportedCodec(result.unsupported))).toBeVisible()
    await expect(page.getByTestId('notice')).toHaveCount(1)
  })
}

for (const codec of ['mp3', 'flac']) {
  test(`FR-010、FR-017: 単体の ${codec} だけに対応するブラウザでも解析し、次は記録を使う`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const canPlayType = HTMLMediaElement.prototype.canPlayType
      HTMLMediaElement.prototype.canPlayType = function (type) {
        return /matroska|webm|ogg/.test(type) ? '' : canPlayType.call(this, type)
      }
    })
    await page.reload()
    const [record] = await analyzeOnce(page, media(`loud.${codec}`))
    expect(record?.key[1]).toBe(`0:${codec}`)
    const lufs = Number(record?.lufs)
    // MP3 のエンコーダーは、音をわずかに小さくする。
    expect(Math.abs(lufs - 20 * Math.log10(0.3))).toBeLessThan(0.5)
    expect((await playback(page))?.volume).toBeCloseTo(gainFor(lufs), 3)
    await expect(page.getByTestId('notice')).toHaveCount(0)

    await page.reload()
    await chooseFiles(page, media(`loud.${codec}`))
    await expectPlaying(page)
    expect(await workerRequests(page)).toEqual(['inspect'])
    expect((await playback(page))?.volume).toBeCloseTo(gainFor(lufs), 3)
    await expect(page.getByTestId('notice')).toHaveCount(0)
  })
}

test('音声なし、無音、ミュートでは、通知を出さない', async ({ page, browserName }) => {
  const decodedBytes = () =>
    page.evaluate(() => {
      const video = document.querySelector<HTMLVideoElement & { webkitAudioDecodedByteCount?: number }>(
        'video',
      )
      return video?.webkitAudioDecodedByteCount ?? null
    })
  await chooseFiles(page, media('no-audio.mp4'))
  await expectPlaying(page)
  if (browserName === 'chromium') expect(await decodedBytes()).toBe(0)
  await expect(page.getByTestId('notice')).toHaveCount(0)

  await chooseFiles(page, media('silent.mp4'))
  // 無音でも、音声は再生されている。
  if (browserName === 'chromium') await expect.poll(decodedBytes).toBeGreaterThan(0)
  await expectPlaying(page)
  await expect(page.getByTestId('notice')).toHaveCount(0)

  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem('splayer.settings') ?? '{"version":1}')
    localStorage.setItem('splayer.settings', JSON.stringify({ ...settings, version: 1, muted: true }))
  })
  await page.reload()
  await chooseFiles(page, media('loud.mp4'))
  await expectPlaying(page)
  expect((await playback(page))?.muted).toBe(true)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})
