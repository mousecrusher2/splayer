import type { Page } from '@playwright/test'
import { expect, openApp, test } from './support'

const throwLater = (page: Page) =>
  page.evaluate(() => {
    setTimeout(() => {
      throw new Error('テストの例外')
    })
  })

/** すべてのテストで自動的に行う検査(support.ts の `watch`)に、1つずつ違反する。 */
const violations: [string, (page: Page) => Promise<unknown>, RegExp][] = [
  [
    'CSP の違反',
    (page) =>
      page.evaluate(() => {
        new Image().src = 'https://splayer.invalid/image.png'
      }),
    /^CSP: /,
  ],
  [
    // 配信元が違えば、タブのアイコンと同じパスでも見逃さない。
    '外部への通信',
    async (page) => {
      await page.route('https://splayer.invalid/**', (route) => route.fulfill({ body: '' }))
      await page.goto('https://splayer.invalid/favicon.svg')
    },
    /^外部への通信: https:\/\/splayer\.invalid\/favicon\.svg$/,
  ],
  [
    '開いた後のリクエスト',
    (page) =>
      page.evaluate(() => {
        new Image().src = '/licenses.md'
      }),
    /^開いた後のリクエスト: /,
  ],
  ['捕まえていない例外', throwLater, /^例外: /],
]

for (const [name, violate, problem] of violations) {
  test(`T153: 追加で作ったページでも、${name}を見つける`, async ({ newPage, watch }) => {
    const page = await newPage()
    await openApp(page)
    expect(watch.problems).toEqual([])
    await violate(page)
    await expect.poll(() => watch.problems).toContainEqual(expect.stringMatching(problem))
    // 見つけられたので、このテストは失敗にしない。閉じた後は、もう増えない。
    await page.context().close()
    watch.problems.length = 0
  })
}

test('T153: 追加で作ったページでの違反は、テストの失敗になる', async ({ newPage, watch }) => {
  // 本体は成功し、終わりの検査だけが失敗する。
  test.fail()
  const page = await newPage()
  await openApp(page)
  await throwLater(page)
  await expect.poll(() => watch.problems).toHaveLength(1)
})
