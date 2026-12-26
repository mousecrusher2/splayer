import type { Page } from '@playwright/test'
import {
  captionList,
  captions,
  chooseCaptions,
  expectCaptions,
  openCaptionList,
  pauseAt,
  savedSettings,
  shownCaptions,
  subtitle,
} from './captions-support'
import { setAnalysis } from './loudness-support'
import {
  button,
  chooseFiles,
  controls,
  expect,
  expectPaused,
  expectPlaying,
  formatSameName,
  holdReads,
  jumpTo,
  labels,
  media,
  openApp,
  playback,
  releaseRead,
  showControls,
  test,
} from './support'

const isFullscreen = (page: Page) => page.evaluate(() => document.fullscreenElement !== null)

test.beforeEach(async ({ page }) => {
  await openApp(page)
  await setAnalysis(page, false)
})

test('US6-1: 初めは表示せず、c で表示と非表示を切り替える', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.ja.srt')])
  await expectPlaying(page)
  await pauseAt(page, 2)
  await expectCaptions(page)
  await page.keyboard.press('c')
  await expectCaptions(page, '今日は「A & B」を見ます')
  await expect(captions(page)).toBeVisible()
  await page.keyboard.press('c')
  await expectCaptions(page)
})

test('US6-2: 一覧から選んだ言語に切り替わり、「オフ」で消える', async ({ page }) => {
  await chooseFiles(page, [
    media('video.mp4'),
    subtitle('動画.ja.vtt'),
    subtitle('動画.en.vtt'),
    subtitle('動画.fr.srt'),
  ])
  await expectPlaying(page)
  await pauseAt(page, 2)
  const list = await openCaptionList(page)
  // 読み込めた順に並ぶため、並びは決まらない。
  await expect(list.getByRole('button')).toHaveCount(4)
  await expect(list.getByRole('button').first()).toHaveText(labels.captionsOff)
  await expect(button(page, labels.captionsOff)).toHaveAttribute('aria-pressed', 'true')
  await list.getByRole('button', { name: '英語', exact: true }).click()
  await expectCaptions(page, 'English line 1')
  await chooseCaptions(page, 'フランス語')
  await expectCaptions(page, 'Ligne française 1')
  expect(await savedSettings(page)).toMatchObject({ captionsOn: true, captionLang: 'fr' })
  await chooseCaptions(page, labels.captionsOff)
  await expectCaptions(page)
  expect(await savedSettings(page)).toMatchObject({ captionsOn: false, captionLang: 'fr' })
  await page.keyboard.press('c')
  await expectCaptions(page, 'Ligne française 1')
})

test('US6-3、FR-029: 操作部が出ている間だけ、その上に動く', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt')])
  await expectPlaying(page)
  await page.keyboard.press('c')
  await pauseAt(page, 2)
  await showControls(page)
  const bottom = async () => {
    const box = await captions(page).locator('p').boundingBox()
    return (box?.y ?? 0) + (box?.height ?? 0)
  }
  const bar = await controls(page).boundingBox()
  await expect.poll(bottom).toBeLessThanOrEqual(bar?.y ?? 0)
  const raised = await bottom()
  await expect(controls(page)).toBeHidden({ timeout: 7000 })
  await expect.poll(bottom).toBeGreaterThan(raised + 40)
  expect(await bottom()).toBeLessThanOrEqual(720)
})

for (const format of ['vtt', 'srt', 'ttml', 'srv1', 'srv2', 'srv3', 'json3']) {
  test(`US6-4: ${format} の字幕が、正しい時刻に正しい文で出る`, async ({ page }) => {
    await chooseFiles(page, [media('video.mp4'), subtitle(`動画.ja.${format}`)])
    await expectPlaying(page)
    await page.keyboard.press('c')
    await pauseAt(page, 0.5)
    await expectCaptions(page)
    const first = '今日は「A & B」を見ます'
    const second = `Tom's "cat" <3`
    for (const [seconds, lines] of [
      [2, [first]],
      [4, [first, second]],
      [6, [second, '3行目の字幕']],
      [8, ['3行目の字幕']],
      [10, []],
      [12, ['上の行\n下の行']],
      [16, ['「<」は「&lt;」と書きます']],
      [19, []],
    ] as const) {
      await jumpTo(page, seconds)
      // vtt だけは、前の行を1つのキューの中で繰り返す。
      await expect.poll(async () => (await shownCaptions(page)).join('\n')).toBe(lines.join('\n'))
    }
  })
}

test('US6-5、US6-6: 希望言語がなければ読み込めた順に一時的に表示し、次の動画では希望言語に戻る', async ({
  page,
}) => {
  await holdReads(page, ['動画.fr.srt'])
  await page.reload()
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.ja.srt')])
  await expectPlaying(page)
  await chooseCaptions(page, '日本語')
  expect((await savedSettings(page)).captionLang).toBe('ja')

  // 指定の順ではフランス語が先でも、先に読み込めた英語を使う。
  await chooseFiles(page, [media('other.webm'), subtitle('動画.fr.srt'), subtitle('動画.en.vtt')])
  await expect.poll(async () => (await playback(page))?.duration).toBeLessThan(15)
  await expectPlaying(page)
  await pauseAt(page, 2)
  await expectCaptions(page, 'English line 1')
  await releaseRead(page, '動画.fr.srt')
  const list = await openCaptionList(page)
  await expect(list.getByRole('button')).toHaveText([labels.captionsOff, '英語', 'フランス語'])
  await expect(list.getByRole('button', { name: '英語' })).toHaveAttribute('aria-pressed', 'true')
  await expectCaptions(page, 'English line 1')
  expect((await savedSettings(page)).captionLang).toBe('ja')

  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt'), subtitle('動画.ja.srt')])
  await expect.poll(async () => (await playback(page))?.duration).toBeGreaterThan(15)
  await expectPlaying(page)
  await pauseAt(page, 2)
  await expectCaptions(page, '今日は「A & B」を見ます')
})

test('US1-9、FR-035: 開き直した後も、選んだ言語と表示が引き継がれる', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt'), subtitle('動画.fr.srt')])
  await expectPlaying(page)
  await chooseCaptions(page, 'フランス語')
  await page.reload()
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt'), subtitle('動画.fr.srt')])
  await expectPlaying(page)
  await pauseAt(page, 6)
  await expectCaptions(page, 'Ligne française 2')
})

test('SC-008: 再生中の字幕は、一時的な表示も含めて、データの時刻から 0.5 秒以内に切り替わる', async ({
  page,
}) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.ja.srt')])
  await expectPlaying(page)
  await chooseCaptions(page, '日本語')
  // 英語だけの動画では、希望言語が日本語のまま、英語を一時的に表示する。
  await chooseFiles(page, [media('other.webm'), subtitle('動画.en.vtt')])
  await expect.poll(async () => (await playback(page))?.duration).toBeLessThan(15)
  await expectPlaying(page)
  await page.evaluate(() => {
    const video = document.querySelector('video')
    const changes: [string, number][] = []
    Object.assign(window, { changes })
    let shown = ''
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="captions"]')?.textContent ?? ''
      if (text === shown) return
      shown = text
      changes.push([text, video?.currentTime ?? Number.NaN])
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
    if (video) video.currentTime = 0
  })
  await expect.poll(async () => (await playback(page))?.ended, { timeout: 20_000 }).toBe(true)
  const changes = await page.evaluate(() => (window as never as { changes: [string, number][] }).changes)
  // 観察を始めたときに出ていた字幕が消える変化は除く。
  const played = changes.slice(changes.findIndex(([text]) => text === 'English line 1'))
  expect(played.map(([text]) => text)).toEqual(['English line 1', '', 'English line 2', '', 'English line 3'])
  for (const [index, expected] of [1, 4, 5, 8, 10].entries()) {
    expect(Math.abs((played[index]?.[1] ?? Number.NaN) - expected)).toBeLessThanOrEqual(0.5)
  }
})

test('FR-009: 一覧を開いている間は、操作部が消えない', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt')])
  await expectPlaying(page)
  const list = await openCaptionList(page)
  await page.waitForTimeout(4000)
  await expect(controls(page)).toBeVisible()
  await expect(list).toBeVisible()
  await list.getByRole('button', { name: '英語' }).click()
  // フォーカスは字幕のボタンに戻らない。
  await page.keyboard.press(' ')
  await expectPaused(page)
  await expect(list).toBeHidden()
})

test('US3-13、FR-040: 全画面のまま字幕を変えられ、Esc は1回目に全画面だけを終える', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt'), subtitle('動画.fr.srt')])
  await expectPlaying(page)
  await page.keyboard.press('f')
  await expect.poll(() => isFullscreen(page)).toBe(true)
  await pauseAt(page, 2)
  await chooseCaptions(page, '英語')
  await expectCaptions(page, 'English line 1')
  await chooseCaptions(page, 'フランス語')
  await expectCaptions(page, 'Ligne française 1')
  expect(await isFullscreen(page)).toBe(true)

  await openCaptionList(page)
  await page.keyboard.press('Escape')
  await expect.poll(() => isFullscreen(page)).toBe(false)
  await page.waitForTimeout(400)
  await expect(captionList(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(captionList(page)).toBeHidden()
})

test('同じ言語の字幕は、ファイル名を添えて見分ける', async ({ page }) => {
  await chooseFiles(page, [
    media('video.mp4'),
    subtitle('動画.ja.srt'),
    subtitle('動画.ja.ttml'),
    subtitle('動画.fr.srt'),
  ])
  await expectPlaying(page)
  const list = await openCaptionList(page)
  const names = (await list.getByRole('button').allInnerTexts()).slice(1).map((text) => text.trim())
  const sameNames = ['動画.ja.srt', '動画.ja.ttml'].map((fileName) => formatSameName('日本語', fileName))
  expect(names.toSorted()).toEqual(['フランス語', ...sameNames].toSorted())
})

test('「言語不明」を選んでも、希望言語は変わらない', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('languages/動画.srt'), subtitle('動画.en.vtt')])
  await expectPlaying(page)
  await chooseCaptions(page, '英語')
  await pauseAt(page, 2)
  await chooseCaptions(page, labels.unknownLanguage)
  await expectCaptions(page, '言語の部分がない字幕')
  expect(await savedSettings(page)).toMatchObject({ captionsOn: true, captionLang: 'en' })
})

test('iPhone の全画面でだけ、ブラウザに字幕を描かせる(R9)', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.ja.srt')])
  await expectPlaying(page)
  await page.keyboard.press('c')
  await pauseAt(page, 4)
  await expectCaptions(page, '今日は「A & B」を見ます', `Tom's "cat" <3`)
  const mode = () => page.evaluate(() => document.querySelector('video')?.textTracks[0]?.mode)
  const send = (type: string) =>
    page.evaluate((name) => document.querySelector('video')?.dispatchEvent(new Event(name)), type)
  expect(await mode()).toBe('hidden')
  await send('webkitbeginfullscreen')
  expect(await mode()).toBe('showing')
  // ブラウザは、記号を書き換えた文を元に戻して描く。
  const drawn = await page.evaluate(() =>
    [...(document.querySelector('video')?.textTracks[0]?.activeCues ?? [])].map(
      (cue) => (cue as VTTCue).getCueAsHTML().textContent,
    ),
  )
  expect(drawn).toEqual(['今日は「A & B」を見ます', `Tom's "cat" <3`])
  await send('webkitendfullscreen')
  expect(await mode()).toBe('hidden')
})
