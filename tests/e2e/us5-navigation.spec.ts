import type { Page } from '@playwright/test'
import { subtitle } from './captions-support'
import { readFrameNumber } from './frame-number'
import { observePlayback, playCalls, setAnalysis } from './loudness-support'
import { expectColor } from './pixels'
import {
  button,
  chooseFiles,
  controls,
  expect,
  expectPaused,
  expectPlaying,
  expectTime,
  holdReads,
  jumpTo,
  labels,
  media,
  messages,
  notice,
  openApp,
  playback,
  pointAt,
  releaseRead,
  seekBar,
  showControls,
  test,
  textFile,
  ytdlp,
} from './support'

const heatmap = (page: Page) => page.getByTestId('heatmap')
const marks = (page: Page) => page.getByTestId('chapter-mark')
const preview = (page: Page) => page.getByTestId('seek-preview')
const image = (page: Page) => page.getByTestId('storyboard-frame')
const currentChapter = (page: Page) => page.getByTestId('current-chapter')
const progress = (page: Page) => page.getByTestId('analysis-progress')
const chapterList = (page: Page) => page.getByRole('dialog', { name: labels.chapters })
const isFullscreen = (page: Page) => page.evaluate(() => document.fullscreenElement !== null)

/**
 * 20秒の動画の `seconds` の位置。Firefox は座標を整数の画素(約 0.016 秒)に丸めるため、手前の秒に
 * ならないよう、わずかに右へずらす。
 */
const timePoint = (page: Page, seconds: number) => pointAt(seekBar(page), (seconds + 0.05) / 20)

async function pointToTime(page: Page, seconds: number): Promise<void> {
  await showControls(page)
  const { x, y } = await timePoint(page, seconds)
  await page.mouse.move(x, y)
}

/** シークバーの `fraction`(0〜1)の位置へポインターを動かす。 */
async function pointToFraction(page: Page, fraction: number): Promise<void> {
  const { x, y } = await pointAt(seekBar(page), fraction)
  await page.mouse.move(x, y)
}

/** 開始、終了、名前で表したチャプターだけを持つ `.info.json`。 */
const chapterFile = (...chapters: [number, number, string][]) =>
  textFile(
    '動画.info.json',
    JSON.stringify({
      chapters: chapters.map(([start_time, end_time, title]) => ({ start_time, end_time, title })),
    }),
  )

/** `seconds` へ移動してから一時停止する。 */
async function pauseAt(page: Page, seconds: number): Promise<void> {
  await jumpTo(page, seconds)
  await page.keyboard.press('k')
  await expectPaused(page)
}

test.beforeEach(async ({ page }) => {
  await observePlayback(page)
  await openApp(page)
  await setAnalysis(page, false)
})

test.describe('heatmap、チャプター、ストーリーボードのある動画', () => {
  test.beforeEach(async ({ page }) => {
    await chooseFiles(page, [media('video.mp4'), ytdlp('sample.info.json'), ytdlp('sample.mhtml')])
    await expectPlaying(page)
  })

  test('US5-1、FR-024: heatmap とチャプターの区切りが、シークバーと同じ横位置に出る', async ({ page }) => {
    await showControls(page)
    await expect(heatmap(page)).toBeVisible()
    const bar = await seekBar(page).boundingBox()
    const graph = await heatmap(page).boundingBox()
    expect(graph?.x).toBeCloseTo(bar?.x ?? Number.NaN, 0)
    expect(graph?.width).toBeCloseTo(bar?.width ?? Number.NaN, 0)

    // 横は秒、縦は 1 から値を引いた座標になっている。山は 12〜14 秒にだけある。
    const filled = await heatmap(page).evaluate((svg) => {
      const path = svg.querySelector('path')
      const { width } = (svg as SVGSVGElement).viewBox.baseVal
      const at = (second: number) => path?.isPointInFill(new DOMPoint(second, 0.02))
      const { x, width: drawn } = path?.getBBox() ?? new DOMRect()
      return { width, right: x + drawn, peak: [11, 12.1, 13, 13.9, 15, 19].map(at) }
    })
    expect(filled.width).toBeCloseTo(20, 0)
    expect(filled.right).toBeLessThanOrEqual(filled.width)
    expect(filled.peak).toEqual([false, true, true, true, false, false])

    // 長さを超えるチャプターと、不正な区間の区切りは出ない。
    await expect(marks(page)).toHaveCount(4)
    for (const [index, start] of [4, 8, 12, 16].entries()) {
      const box = await marks(page).nth(index).boundingBox()
      const { x } = await pointAt(seekBar(page), start / 20)
      expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - x)).toBeLessThan(2)
    }
  })

  test('US5-3、SC-006: グラフの山と同じ横位置をクリックすると、その時刻へ移動する', async ({ page }) => {
    await showControls(page)
    const { x, y } = await pointAt(seekBar(page), 13 / 20)
    await page.mouse.click(x, y)
    await expectTime(page, 13)
  })

  test('US5-4: 次と前のチャプターへキーで移動し、現在のチャプター名が変わる', async ({ page }) => {
    await pauseAt(page, 1)
    await showControls(page)
    await expect(currentChapter(page)).toHaveText('はじまり')
    for (const [start, title] of [
      [4, '準備'],
      [8, '本編'],
      [12, '見どころ'],
      [16, 'まとめ'],
    ] as const) {
      await page.keyboard.press('Control+ArrowRight')
      await expectTime(page, start, 0.05, 0.05)
      await expect(currentChapter(page)).toHaveText(title)
    }
    // 最後のチャプターの次はない。長さの外にあるチャプターへも移動しない。
    await page.keyboard.press('Control+ArrowRight')
    await page.waitForTimeout(300)
    await expectTime(page, 16, 0.05, 0.05)

    // 開始から3秒未満なら1つ前へ、3秒以上なら今のチャプターの先頭へ戻る。
    await page.keyboard.press('Control+ArrowLeft')
    await expectTime(page, 12, 0.05, 0.05)
    await jumpTo(page, 14.5)
    await page.keyboard.press('Control+ArrowLeft')
    await expectTime(page, 8, 0.05, 0.05)
    await jumpTo(page, 11.5)
    await page.keyboard.press('Control+ArrowLeft')
    await expectTime(page, 8, 0.05, 0.05)
    await expect(currentChapter(page)).toHaveText('本編')
    await expectPaused(page)
  })

  test('FR-024: 再生が進んで次のチャプターに入ると、チャプター名が変わる', async ({ page }) => {
    await showControls(page)
    await jumpTo(page, 3)
    await expect(currentChapter(page)).toHaveText('はじまり')
    await expect(currentChapter(page)).toHaveText('準備')
    await expectTime(page, 4, 1)
  })

  test('US5-4、FR-009: 一覧を開いている間は操作部が消えず、選ぶとその開始時刻へ移動する', async ({
    page,
  }) => {
    await showControls(page)
    await button(page, labels.chapters).click()
    const list = page.getByRole('dialog', { name: labels.chapters })
    await expect(list.getByRole('button')).toHaveText([
      /^はじまり\s*0:00$/,
      /^準備\s*0:04$/,
      /^本編\s*0:08$/,
      /^見どころ\s*0:12$/,
      /^まとめ\s*0:16$/,
    ])
    await page.waitForTimeout(4000)
    await expect(controls(page)).toBeVisible()
    await expect(list).toBeVisible()
    await list.getByRole('button', { name: '見どころ' }).click()
    await expectTime(page, 12)
    await expect(list).toBeHidden()
    await expect(currentChapter(page)).toHaveText('見どころ')
    // フォーカスはボタンに戻らず、Space は再生を切り替える。
    await page.keyboard.press(' ')
    await expectPaused(page)
    await expect(list).toBeHidden()
  })

  test('FR-019、US3-13: 全画面で一覧を開いたとき、1回目の Esc は全画面だけを終える', async ({ page }) => {
    await page.keyboard.press('f')
    await expect.poll(() => isFullscreen(page)).toBe(true)
    await showControls(page)
    await button(page, labels.chapters).click()
    const list = page.getByRole('dialog', { name: labels.chapters })
    await expect(list).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(() => isFullscreen(page)).toBe(false)
    await page.waitForTimeout(400)
    await expect(list).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(list).toBeHidden()
  })

  test('FR-042: 末尾で止まった後にチャプターを移動すると、再生が再開する', async ({ page }) => {
    await jumpTo(page, -0.7)
    await expect.poll(async () => (await playback(page))?.ended).toBe(true)
    await page.keyboard.press('Control+ArrowLeft')
    await expectPlaying(page)
    await expectTime(page, 16, 3)

    await jumpTo(page, -0.7)
    await expect.poll(async () => (await playback(page))?.ended).toBe(true)
    await showControls(page)
    await button(page, labels.chapters).click()
    await page.getByRole('dialog').getByRole('button', { name: '準備' }).click()
    await expectPlaying(page)
    await expectTime(page, 4, 3)
  })

  test('US5-5、FR-031: 指した位置の時刻、チャプター名、画像が出る', async ({ page }) => {
    for (const [seconds, time, title, color] of [
      [1, '0:01', 'はじまり', '#ff0000'],
      [5, '0:05', '準備', '#ffff00'],
      [11, '0:11', '本編', '#0000ff'],
      // 2枚目の画像。
      [13, '0:13', '見どころ', '#ff00ff'],
      [19, '0:19', 'まとめ', '#804000'],
    ] as const) {
      await pointToTime(page, seconds)
      await expect(preview(page)).toContainText(time)
      await expect(preview(page)).toContainText(title)
      await expect(image(page)).toBeVisible()
      await expectColor(page, image(page), color)
    }
  })

  test('左右の端を指しても、画面の外にはみ出さない', async ({ page }) => {
    for (const fraction of [0, 1]) {
      await showControls(page)
      const { x, y } = await pointAt(seekBar(page), fraction)
      await page.mouse.move(x + (fraction === 0 ? 1 : -1), y)
      await expect(image(page)).toBeVisible()
      const box = await preview(page).boundingBox()
      expect(box?.x).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(1280)
    }
  })

  test('US5-6、FR-028: 別のメディアだけを指定すると、以前のデータは出なくなる', async ({ page }) => {
    await chooseFiles(page, media('other.webm'))
    await expect.poll(async () => (await playback(page))?.duration).toBeLessThan(15)
    await expectPlaying(page)
    await showControls(page)
    await expect(heatmap(page)).toHaveCount(0)
    await expect(marks(page)).toHaveCount(0)
    await expect(currentChapter(page)).toHaveText('')
    await expect(button(page, labels.chapters)).toBeDisabled()
    const { x, y } = await pointAt(seekBar(page), 0.5)
    await page.mouse.move(x, y)
    await expect(preview(page)).toHaveText('0:06')
    await expect(image(page)).toHaveCount(0)
  })
})

test('US5-2、FR-026: 再生中に .info.json だけを加えても、再生は途切れない', async ({ page }) => {
  await chooseFiles(page, media('video.mp4'))
  await expectPlaying(page)
  await showControls(page)
  await expect(heatmap(page)).toHaveCount(0)
  await page.evaluate(() => {
    const video = document.querySelector('video')
    for (const type of ['pause', 'seeking', 'emptied', 'waiting'])
      video?.addEventListener(type, () => {
        document.body.dataset.interrupted = type
      })
  })
  await chooseFiles(page, ytdlp('sample.info.json'))
  await expect(heatmap(page)).toBeVisible()
  await expect(marks(page)).toHaveCount(4)
  await expectPlaying(page)
  expect(await page.evaluate(() => document.body.dataset.interrupted)).toBeUndefined()
  expect(await playCalls(page)).toHaveLength(1)
})

test('US5-5: 画像がなくても、指している間とドラッグ中に時刻とチャプター名が出る', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), ytdlp('sample.info.json')])
  await expectPlaying(page)
  await pointToTime(page, 5)
  await expect(preview(page)).toContainText('準備')
  await expect(preview(page)).toContainText('0:05')
  await expect(image(page)).toHaveCount(0)
  await page.mouse.down()
  const { x, y } = await timePoint(page, 13)
  // ドラッグ中は、シークバーから離れてもよい。
  await page.mouse.move(x, y - 200)
  await expect(preview(page)).toContainText('見どころ')
  await expect(preview(page)).toContainText('0:13')
  await expectTime(page, 13)
  await page.mouse.up()
})

test('FR-031: .mhtml だけで配置を推定できれば画像を出す', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), ytdlp('sample-L3.mhtml')])
  await expectPlaying(page)
  for (const [seconds, color] of [
    [3, '#ff8000'],
    [17, '#808080'],
    [19, '#804000'],
  ] as const) {
    await pointToTime(page, seconds)
    await expectColor(page, image(page), color)
  }
})

test('FR-031: 配置が分からない .mhtml は画像も通知も出さず、.info.json を後から加えると画像が出る', async ({
  page,
}) => {
  await chooseFiles(page, [media('video.mp4'), ytdlp('sample.mhtml')])
  await expectPlaying(page)
  await pointToTime(page, 7)
  await expect(preview(page)).toHaveText('0:07')
  await expect(image(page)).toHaveCount(0)
  await expect(page.getByTestId('notice')).toHaveCount(0)
  await chooseFiles(page, ytdlp('sample.info.json'))
  await pointToTime(page, 7)
  await expectColor(page, image(page), '#00ff00')
})

test('メディアの長さを超えるデータは表示しない', async ({ page }) => {
  await chooseFiles(page, [media('short.mp4'), ytdlp('sample.info.json')])
  await expectPlaying(page)
  await page.keyboard.press('k')
  await showControls(page)
  await expect(heatmap(page)).toBeVisible()
  const drawn = await heatmap(page).evaluate((svg) => {
    const box = svg.querySelector('path')?.getBBox()
    return (box?.x ?? 0) + (box?.width ?? 0) - (svg as SVGSVGElement).viewBox.baseVal.width
  })
  expect(drawn).toBeLessThanOrEqual(0.001)
  await expect(marks(page)).toHaveCount(0)
  await button(page, labels.chapters).click()
  await expect(page.getByRole('dialog').getByRole('button')).toHaveCount(1)
})

test('FR-027: 読み取れないデータはファイル名を示して伝え、再生と残りのデータには影響しない', async ({
  page,
}) => {
  await chooseFiles(page, [media('video.mp4'), ytdlp('unreadable.info.json'), ytdlp('unreadable.mhtml')])
  await expectPlaying(page)
  await expect(notice(page, messages.unreadableData('unreadable.info.json'))).toBeVisible()
  await expect(notice(page, messages.unreadableData('unreadable.mhtml'))).toBeVisible()
  await chooseFiles(page, ytdlp('sample.info.json'))
  await showControls(page)
  await expect(heatmap(page)).toBeVisible()
  await expectPlaying(page)
})

test('FR-027: 一度に表示しきれない数のファイルを読み取れなくても、すべての名前を見せてから消す', async ({
  page,
}) => {
  test.slow()
  await chooseFiles(page, media('long.webm'))
  await expectPlaying(page)
  await page.evaluate(() => {
    document.querySelector('video')?.addEventListener('pause', () => {
      document.body.dataset.interrupted = 'pause'
    })
  })
  const names = Array.from({ length: 8 }, (_, index) => `動画.${index + 1}.vtt`)
  // それぞれの通知が見えていた時間を、ページの中で数える。
  await page.evaluate(() => {
    const interval = 100
    const seen: Record<string, number> = {}
    setInterval(() => {
      for (const element of document.querySelectorAll('[data-testid=notice]')) {
        const text = element.textContent ?? ''
        if (element.checkVisibility()) seen[text] = (seen[text] ?? 0) + interval
      }
      document.body.dataset.seen = JSON.stringify(seen)
    }, interval)
  })
  await chooseFiles(
    page,
    names.map((name) => textFile(name, '字幕ではない')),
  )
  const seconds = async () => {
    const seen: Record<string, number> = JSON.parse(
      await page.evaluate(() => document.body.dataset.seen ?? '{}'),
    )
    return names.map((name) => (seen[messages.unreadableData(name)] ?? 0) / 1000)
  }
  // どの通知も、読めるだけの時間は見えている。
  await expect.poll(async () => Math.min(...(await seconds())), { timeout: 40_000 }).toBeGreaterThan(5)
  await expect(page.getByTestId('notice')).toHaveCount(0, { timeout: 15_000 })
  await expectPlaying(page)
  expect(await page.evaluate(() => document.body.dataset.interrupted)).toBeUndefined()
})

test('項目がすべて null の .info.json は、通知せずに受け入れる', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), ytdlp('nulls.info.json')])
  await expectPlaying(page)
  await showControls(page)
  await expect(heatmap(page)).toHaveCount(0)
  await expect(button(page, labels.chapters)).toBeDisabled()
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

test('R10: 整数の fps を持つ .info.json を加えても、1フレームずつ動く', async ({ page }) => {
  await chooseFiles(page, [media('frames-29.97.mp4'), ytdlp('sample.info.json')])
  await expectPlaying(page)
  await pauseAt(page, 8.3)
  let shown = await readFrameNumber(page)
  for (const key of '....,,') {
    await page.keyboard.press(key)
    shown += key === '.' ? 1 : -1
    await expect.poll(() => readFrameNumber(page)).toBe(shown)
  }
})

test.describe('再生開始を待つ間', () => {
  test('FR-044、FR-021: 解析中も指した位置の時刻とチャプター名が出て、クリックとドラッグでは移動しない', async ({
    page,
  }) => {
    test.slow()
    await setAnalysis(page, true)
    await chooseFiles(page, media('long.webm'))
    await expect(progress(page)).toBeVisible()
    await chooseFiles(page, chapterFile([0, 900, '前半'], [900, 1800, '後半']))
    await showControls(page)
    await expect(marks(page)).toHaveCount(1)
    await pointToFraction(page, 0.25)
    await expect(preview(page)).toHaveText(/^前半7:[23]\d$/)
    await page.mouse.down()
    await page.mouse.up()
    await page.mouse.down()
    await pointToFraction(page, 0.75)
    await expect(preview(page)).toHaveText(/^後半22:[23]\d$/)
    expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true })
    await expect(progress(page)).toBeVisible()

    // 押したまま再生が始まっても、待っている間に始めたドラッグではシークしない。
    await expect(progress(page)).toBeHidden({ timeout: 60_000 })
    await expectPlaying(page)
    await pointToFraction(page, 0.25)
    await expect(preview(page)).toContainText('前半')
    await page.mouse.up()
    await page.waitForTimeout(300)
    await expectTime(page, 0, 10)
    // 押し直せばシークする。
    await page.mouse.down()
    await page.mouse.up()
    await expectTime(page, 450, 5, 5)
  })

  test('FR-044、FR-031: 読み込みだけを待つ間も画像が出て、クリックとドラッグでは移動しない', async ({
    page,
  }) => {
    await setAnalysis(page, true)
    await holdReads(page, ['動画.en.vtt'])
    await page.reload()
    await chooseFiles(page, [
      media('video.mp4'),
      ytdlp('sample.info.json'),
      ytdlp('sample.mhtml'),
      subtitle('動画.en.vtt'),
    ])
    // 動画を開く前に指しても、何も出ない。
    await showControls(page)
    await expect(heatmap(page)).toBeVisible()
    await pointToTime(page, 5)
    await expect(preview(page)).toContainText('0:05')
    await expect(preview(page)).toContainText('準備')
    await expectColor(page, image(page), '#ffff00')
    await expect(progress(page)).toBeHidden()
    await page.mouse.down()
    await pointToTime(page, 13)
    await expect(preview(page)).toContainText('0:13')
    await expectColor(page, image(page), '#ff00ff')
    expect(await playback(page)).toMatchObject({ currentTime: 0, paused: true })
    expect(await playCalls(page)).toEqual([])

    await releaseRead(page, '動画.en.vtt')
    await expectPlaying(page)
    await pointToTime(page, 17)
    await expect(preview(page)).toContainText('まとめ')
    await page.mouse.up()
    await page.waitForTimeout(300)
    await expectTime(page, 0, 8)
    expect((await playCalls(page)).map(({ time }) => time)).toEqual([0])
  })

  test('ファイルを開いていないときは、シークバーを指しても何も出ない', async ({ page }) => {
    await showControls(page)
    await pointToFraction(page, 0.5)
    await page.mouse.down()
    await page.waitForTimeout(300)
    await expect(preview(page)).toHaveCount(0)
    await page.mouse.up()
  })
})

for (const [name, extra] of [
  // yt-dlp の最後のチャプターは、長さを整数の秒にした時刻で終わる。
  ['より少し前に', -0.6],
  ['ちょうどで', 0],
  ['より後で', 3],
] as const) {
  test(`FR-024: 動画の長さ${name}終わるチャプターの名前と印は、末尾で止まった後も残る`, async ({ page }) => {
    await chooseFiles(page, media('video.mp4'))
    await expectPlaying(page)
    const duration = (await playback(page))?.duration ?? Number.NaN
    await chooseFiles(page, chapterFile([0, 10, '前半'], [10, duration + extra, '後半']))
    await showControls(page)
    await expect(currentChapter(page)).toHaveText('前半')
    // 一時停止中に末尾へ移動したときと、シークバーの右端を指したとき。
    await pauseAt(page, 2)
    await expect(currentChapter(page)).toHaveText('前半')
    await page.keyboard.press('End')
    await expectTime(page, duration, 0.05, 0.05)
    await expect(currentChapter(page)).toHaveText('後半')
    await showControls(page)
    const { x, y } = await pointAt(seekBar(page), 1)
    await page.mouse.move(x - 0.01, y)
    await expect(preview(page)).toContainText('後半')

    // 最後まで再生したとき。
    await page.keyboard.press('k')
    await expectPlaying(page)
    await jumpTo(page, -0.7)
    await expect.poll(async () => (await playback(page))?.ended).toBe(true)
    await page.waitForTimeout(300)
    await expect(currentChapter(page)).toHaveText('後半')
    await showControls(page)
    await button(page, labels.chapters).click()
    const last = chapterList(page).getByRole('button', { name: '後半' })
    await expect(last).toHaveAttribute('aria-pressed', 'true')
    await button(page, labels.chapters).click()
  })
}

test('FR-009: 開いていた一覧は、使えなくなると閉じ、後からチャプターを加えても開かない', async ({ page }) => {
  await chooseFiles(page, [media('video.mp4'), ytdlp('sample.info.json')])
  await expectPlaying(page)
  await showControls(page)
  await button(page, labels.chapters).click()
  await expect(chapterList(page)).toBeVisible()
  await chooseFiles(page, media('other.webm'))
  await expect(button(page, labels.chapters)).toBeDisabled()
  await expect(chapterList(page)).toBeHidden()
  await expectPlaying(page)
  await chooseFiles(page, ytdlp('sample.info.json'))
  await expect(button(page, labels.chapters)).toBeEnabled()
  await page.waitForTimeout(500)
  await expect(chapterList(page)).toBeHidden()
  // 操作がなければ、操作部は消える。
  await expect(controls(page)).toBeHidden()
  // もう一度押せば開く。
  await showControls(page)
  await button(page, labels.chapters).click()
  await expect(chapterList(page)).toBeVisible()
})
