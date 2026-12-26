import {
  chooseCaptions,
  expectCaptions,
  openCaptionList,
  pauseAt,
  savedSettings,
  subtitle,
} from './captions-support'
import { setAnalysis } from './loudness-support'
import {
  chooseFiles,
  expect,
  expectPlaying,
  holdReads,
  jumpTo,
  labels,
  media,
  messages,
  notice,
  openApp,
  playback,
  releaseRead,
  test,
} from './support'

const name = '動画.ja.vtt'
const original = '今日は「A & B」を見ます'
const revised = '明日は「A & B」を見ます'

test.beforeEach(async ({ page }) => {
  await openApp(page)
  await setAnalysis(page, false)
})

test('US6-7: 表示中に同名の修正版を加えると、選び直さずに、現在の位置の文に変わる', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle(name), subtitle('動画.en.vtt')])
  await expectPlaying(page)
  await chooseCaptions(page, '日本語')
  // 希望言語とは違う字幕を選んでいても、選択が保たれることを確かめられるようにする。
  await pauseAt(page, 2)
  await expectCaptions(page, original)
  // 一時停止中でも、読み込めた時点で変わる。
  await chooseFiles(page, subtitle(`revised/${name}`))
  await expectCaptions(page, revised)
  const list = await openCaptionList(page)
  await expect(list.getByRole('button')).toHaveCount(3)
  await expect(list.getByRole('button', { name: '日本語' })).toHaveAttribute('aria-pressed', 'true')
  expect(await savedSettings(page)).toMatchObject({ captionsOn: true, captionLang: 'ja' })
  // 古い版の文は、後の時刻にも残らない。
  await jumpTo(page, 12)
  await expectCaptions(page, '修正した上の行\n修正した下の行')
})

test('US6-7: 再生中に置き換えても、再生は途切れない', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt')])
  await expectPlaying(page)
  await page.keyboard.press('c')
  await jumpTo(page, 1.2)
  await expectCaptions(page, 'English line 1')
  await chooseFiles(page, subtitle('revised/動画.en.vtt'))
  await expectCaptions(page, 'Revised line 1')
  await expectPlaying(page)
  await expectCaptions(page, 'Revised line 2')
})

test('US6-8: A、B の順に指定して B、A の順に読み込めても、B だけが残る', async ({ page }) => {
  await holdReads(page, [name])
  await page.reload()
  await chooseFiles(page, [media('video.mp4'), subtitle(name), subtitle(`revised/${name}`)])
  await expectPlaying(page)
  await page.keyboard.press('c')
  await pauseAt(page, 2)
  await releaseRead(page, name, 1)
  await expectCaptions(page, revised)
  await releaseRead(page, name, 0)
  await page.waitForTimeout(300)
  await expectCaptions(page, revised)
  const list = await openCaptionList(page)
  await expect(list.getByRole('button')).toHaveText([labels.captionsOff, '日本語'])
})

test('先に指定した大きなファイルが、後から加えた修正版より遅く読み込めても、修正版が残る', async ({
  page,
}) => {
  await holdReads(page, [name])
  await page.reload()
  await chooseFiles(page, [media('video.mp4'), subtitle(name)])
  await expectPlaying(page)
  await page.keyboard.press('c')
  await pauseAt(page, 2)
  await chooseFiles(page, subtitle(`revised/${name}`))
  await releaseRead(page, name, 1)
  await expectCaptions(page, revised)
  await releaseRead(page, name, 0)
  await page.waitForTimeout(300)
  await expectCaptions(page, revised)
})

test('FR-027: 修正版が読み取れなければ、通知して、元の字幕と選択を残す', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt'), subtitle(name)])
  await expectPlaying(page)
  await chooseCaptions(page, '日本語')
  await pauseAt(page, 2)
  await chooseFiles(page, subtitle(`broken/${name}`))
  await expect(notice(page, messages.unreadableData(name))).toBeVisible()
  await expectCaptions(page, original)
  const list = await openCaptionList(page)
  await expect(list.getByRole('button')).toHaveCount(3)
  await expect(list.getByRole('button', { name: '日本語' })).toHaveAttribute('aria-pressed', 'true')
})

test('字幕がオフのときに加えても、オフのままになる', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle(name)])
  await expectPlaying(page)
  await pauseAt(page, 2)
  await chooseFiles(page, subtitle(`revised/${name}`))
  const list = await openCaptionList(page)
  await expect(list.getByRole('button')).toHaveCount(2)
  await expectCaptions(page)
  await expect(list.getByRole('button', { name: labels.captionsOff })).toHaveAttribute('aria-pressed', 'true')
  await list.getByRole('button', { name: '日本語' }).click()
  await expectCaptions(page, revised)
})

test('別の動画に切り替えると、以前の動画の字幕の選択は引き継がない', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), subtitle('動画.en.vtt'), subtitle('languages/動画.srt')])
  await expectPlaying(page)
  await chooseCaptions(page, '英語')
  await chooseCaptions(page, labels.unknownLanguage)
  await chooseFiles(page, [media('other.webm'), subtitle('動画.en.vtt'), subtitle('languages/動画.srt')])
  await expect.poll(async () => (await playback(page))?.duration).toBeLessThan(15)
  await expectPlaying(page)
  await pauseAt(page, 2)
  await expectCaptions(page, 'English line 1')
})
