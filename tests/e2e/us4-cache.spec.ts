import type { Page } from '@playwright/test'
import { analyzeOnce, readRecords, replaceRecords } from './cache-support'
import {
  gainFor,
  observePlayback,
  outputLoudness,
  playCalls,
  setAnalysis,
  workerRequests,
} from './loudness-support'
import {
  chooseFiles,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  type FileVariation,
  jumpTo,
  media,
  openApp,
  playback,
  test,
  writeVariation,
} from './support'

const loudGain = gainFor(20 * Math.log10(0.3))
const volume = async (page: Page) => (await playback(page))?.volume
const analyzed = async (page: Page) => (await workerRequests(page)).includes('analyze')

test.beforeEach(async ({ page }) => {
  await observePlayback(page)
  await openApp(page)
})

/** 開き直してから、同じ準備のままファイルを指定する。 */
async function reopen(page: Page, path: string): Promise<void> {
  await page.reload()
  await chooseFiles(page, path)
  await expectPlaying(page)
}

test('US4-1、SC-001: 開き直すと、解析せずに最初の瞬間から補正する', async ({ page }) => {
  await analyzeOnce(page, media('loud.mp4'))
  await page.reload()
  await page.evaluate(() => window.recordNext(2))
  await chooseFiles(page, media('loud.mp4'))
  await expectPlaying(page)
  expect(await workerRequests(page)).toEqual(['inspect'])
  const calls = await playCalls(page)
  expect(calls).toHaveLength(1)
  expect(calls[0]?.volume).toBeCloseTo(loudGain, 2)
  expect(Math.abs((await outputLoudness(page)) + 24)).toBeLessThanOrEqual(0.5)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('US2-7: オプトアウト中でも、記録があれば補正する', async ({ page }) => {
  await analyzeOnce(page, media('loud.mp4'))
  await page.reload()
  await setAnalysis(page, false)
  await chooseFiles(page, media('loud.mp4'))
  await expectPlaying(page)
  expect(await analyzed(page)).toBe(false)
  expect(await volume(page)).toBeCloseTo(loudGain, 2)
})

test('無音で値が定まらなかった結果も、解析し直さない', async ({ page }) => {
  const records = await analyzeOnce(page, media('silent.mp4'))
  expect(records.map(({ lufs }) => lufs)).toEqual([null])
  await reopen(page, media('silent.mp4'))
  expect(await analyzed(page)).toBe(false)
  expect(await volume(page)).toBe(1)
})

const variations: [string, FileVariation, boolean][] = [
  ['名前だけが違う', { name: 'renamed.mp4' }, false],
  ['大きさだけが違う', { extraBytes: 1 }, false],
  ['更新日時だけが違う', { modified: new Date(1_760_000_001_000) }, false],
  ['照合する範囲の中身だけが違う', { edit: 'matched' }, false],
  ['照合する範囲の外の中身だけが違う', { edit: 'unmatched' }, true],
]
for (const [name, variation, reused] of variations) {
  test(`US4-2、FR-018: ${name}ファイルでは、解析結果と位置を${reused ? '使う' : '使わない'}`, async ({
    page,
  }, testInfo) => {
    const directory = testInfo.outputPath()
    await analyzeOnce(page, await writeVariation(directory, media('loud.mp4')))
    await jumpTo(page, 6)
    await page.keyboard.press('k')
    await expectPaused(page)
    await reopen(page, await writeVariation(directory, media('loud.mp4'), variation))
    expect(await analyzed(page)).toBe(!reused)
    await expectTime(page, reused ? 6 : 0, 3)
    expect(await volume(page)).toBeCloseTo(loudGain, 2)
  })
}

test('US4-3: 解析の途中で閉じたら、途中の結果は使わず、解析し直す', async ({ page }) => {
  await chooseFiles(page, media('long.webm'))
  await expect(page.getByTestId('analysis-progress')).toContainText(/[1-9]\d*%/)
  await page.reload()
  await chooseFiles(page, media('long.webm'))
  await expect(page.getByTestId('analysis-progress')).toBeVisible()
  expect(await analyzed(page)).toBe(true)
  expect(await readRecords(page)).toEqual([])
})

/** 解析結果の読み出しか保存だけを失敗させる。 */
const breakDatabase = (page: Page, method: 'get' | 'put') =>
  page.addInitScript((name) => {
    const original = IDBObjectStore.prototype[name] as (...args: unknown[]) => IDBRequest
    IDBObjectStore.prototype[name] = function (this: IDBObjectStore, ...args: unknown[]) {
      if (this.name === 'loudness') throw new DOMException('broken by the test', 'UnknownError')
      return original.apply(this, args)
    } as never
  }, method)

test('読み出しに失敗したら、解析し直して補正する', async ({ page }) => {
  await analyzeOnce(page, media('loud.mp4'))
  await breakDatabase(page, 'get')
  await reopen(page, media('loud.mp4'))
  expect(await analyzed(page)).toBe(true)
  expect(await volume(page)).toBeCloseTo(loudGain, 2)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('US4-4: オプトアウト中に読み出しに失敗したら、通知も解析もせずに元の音量で始める', async ({ page }) => {
  await analyzeOnce(page, media('loud.mp4'))
  await setAnalysis(page, false)
  await breakDatabase(page, 'get')
  await reopen(page, media('loud.mp4'))
  expect(await analyzed(page)).toBe(false)
  expect(await volume(page)).toBe(1)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('保存に失敗しても、通知せずに補正する', async ({ page }) => {
  await breakDatabase(page, 'put')
  await reopen(page, media('loud.mp4'))
  expect(await volume(page)).toBeCloseTo(loudGain, 2)
  await expect(page.getByTestId('notice')).toHaveCount(0)
  expect(await readRecords(page)).toEqual([])
})

test('IndexedDB が使えなくても、補正して再生する', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('broken by the test', 'SecurityError')
    }
  })
  await reopen(page, media('loud.mp4'))
  expect(await volume(page)).toBeCloseTo(loudGain, 2)
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('FR-017: 別の音声の結果と、古い計算方法の結果は使わない', async ({ page }) => {
  const [record] = await analyzeOnce(page, media('loud.mp4'))
  if (!record) throw new Error('記録がありません')
  const [fileId, trackKey, algorithm] = record.key
  expect(trackKey).toBe('0:aac')
  await replaceRecords(page, [
    { key: [fileId, '1:aac', algorithm], lufs: -4 },
    { key: [fileId, '0:opus', algorithm], lufs: -4 },
    { key: [fileId, trackKey, algorithm - 1], lufs: -4 },
  ])
  await reopen(page, media('loud.mp4'))
  expect(await analyzed(page)).toBe(true)
  expect(await volume(page)).toBeCloseTo(loudGain, 2)
})

test('FR-017: 値が正しくない記録は使わない', async ({ page }) => {
  const [record] = await analyzeOnce(page, media('loud.mp4'))
  if (!record) throw new Error('記録がありません')
  await replaceRecords(page, [{ key: record.key, lufs: '-4' }])
  await reopen(page, media('loud.mp4'))
  expect(await analyzed(page)).toBe(true)
  expect(await volume(page)).toBeCloseTo(loudGain, 2)
})

test('記録のキーは、実際に鳴る音声を指す', async ({ page, browserName }) => {
  // どの音声が鳴るかは、us2-track-selection.spec.ts で素の再生と比べている。
  const [record] = await analyzeOnce(page, media('two-second.mp4'))
  const index = browserName === 'firefox' ? 0 : 1
  expect(record?.key[1]).toBe(`${index}:aac`)
  await reopen(page, media('two-second.mp4'))
  expect(await analyzed(page)).toBe(false)
  expect(await volume(page)).toBeCloseTo(gainFor(index === 0 ? -9.8 : -16.5), 2)
})
