import { describe, expect, it } from 'vitest'
import { type DataFile, loadData } from '@/metadata/load-data'
import type { Reader } from '@/metadata/readers'
import type { Reading } from '@/metadata/video-data'
import { addCandidate, createStore, settle } from '../session/fakes'

/** 完了の順を呼び出し側が決められる読み取り処理。 */
function controlledReader() {
  const pending = new Map<File, PromiseWithResolvers<Reading>>()
  const read: Reader = (file) => {
    const result = Promise.withResolvers<Reading>()
    pending.set(file, result)
    return result.promise
  }
  const finish = async ({ file }: DataFile, reading: Reading | Error) => {
    const result = pending.get(file)
    if (!result) throw new Error(`${file.name} の読み取りは始まっていません`)
    if (reading instanceof Error) result.reject(reading)
    else result.resolve(reading)
    await settle()
  }
  return { table: { info: read, subtitle: read }, finish }
}

const subtitleFile = (name: string): DataFile => ({ kind: 'subtitle', file: new File([], name) })
const infoFile = (): DataFile => ({ kind: 'info', file: new File([], 'a.info.json') })

const subtitle = ({ file }: DataFile, text = file.name): Reading => ({
  kind: 'subtitle',
  fileName: file.name,
  lang: null,
  cues: [{ start: 0, end: 1, text }],
})
const info = (title: string): Reading => ({
  kind: 'info',
  heatmap: [],
  chapters: [{ start: 0, end: 1, title }],
  fps: null,
  storyboardLayouts: [],
})

function setup() {
  const store = createStore()
  const id = addCandidate(store)
  return { store, id, ...controlledReader() }
}

describe('動画データの読み込み', () => {
  it('種類によらず、読み込みを始める前に指定順を割り当てる', async () => {
    const { store, id, table, finish } = setup()
    const files = [infoFile(), subtitleFile('a.vtt'), subtitleFile('b.vtt')]
    loadData(store, id, files, table)
    expect(store.target(id)).toMatchObject({ pendingData: 3, nextInputOrder: 3 })
    const later = subtitleFile('c.vtt')
    loadData(store, id, [later], table)
    expect(store.target(id)).toMatchObject({ pendingData: 4, nextInputOrder: 4 })

    await finish(later, subtitle(later))
    await finish(files[2]!, subtitle(files[2]!))
    expect(store.target(id)?.data.subtitles).toMatchObject([
      { fileName: 'c.vtt', order: 0, inputOrder: 3 },
      { fileName: 'b.vtt', order: 1, inputOrder: 2 },
    ])
  })

  it('成功、失敗、古い指定の破棄のどれでも、件数を1回だけ減らす', async () => {
    const { store, id, table, finish } = setup()
    const files = [subtitleFile('a.vtt'), subtitleFile('a.vtt'), subtitleFile('b.vtt')]
    loadData(store, id, files, table)
    const counts: (number | undefined)[] = []
    const record = () => counts.push(store.target(id)?.pendingData)
    await finish(files[1]!, subtitle(files[1]!, '新しい版'))
    record()
    await finish(files[0]!, subtitle(files[0]!, '古い版'))
    record()
    await finish(files[2]!, new Error('読み取れない'))
    record()
    expect(counts).toEqual([2, 1, 0])
    expect(store.target(id)?.data.subtitles.map(({ cues }) => cues[0]?.text)).toEqual(['新しい版'])
  })

  it('読み取れないファイルを名前とともに伝え、残りを使う', async () => {
    const { store, id, table, finish } = setup()
    const files = [subtitleFile('壊れた.vtt'), subtitleFile('b.vtt')]
    loadData(store, id, files, table)
    await finish(files[0]!, new Error('読み取れない'))
    await finish(files[1]!, subtitle(files[1]!))
    expect(store.get().notices).toMatchObject([{ kind: 'unreadable-data', detail: '壊れた.vtt' }])
    expect(store.target(id)?.data.subtitles).toHaveLength(1)
  })

  it('.info.json の完了の順が逆でも、後から指定したものが残る', async () => {
    const { store, id, table, finish } = setup()
    const [first, second] = [infoFile(), infoFile()]
    loadData(store, id, [first], table)
    loadData(store, id, [second], table)
    await finish(second, info('後'))
    await finish(first, info('先'))
    expect(store.target(id)?.data.chapters).toMatchObject([{ title: '後' }])
    expect(store.target(id)?.pendingData).toBe(0)
  })

  it('候補に読み込み中だった結果を、受け入れた後のセッションに反映する', async () => {
    const { store, id, table, finish } = setup()
    const files = [subtitleFile('a.vtt'), subtitleFile('b.vtt')]
    loadData(store, id, files, table)
    await finish(files[0]!, subtitle(files[0]!))
    store.acceptCandidate()
    expect(store.get().session).toMatchObject({ pendingData: 1, nextInputOrder: 2 })
    await finish(files[1]!, subtitle(files[1]!))
    expect(store.get().session?.data.subtitles.map(({ fileName }) => fileName)).toEqual(['a.vtt', 'b.vtt'])
    expect(store.get().session?.pendingData).toBe(0)
  })

  it('破棄した候補の結果と通知を捨てる', async () => {
    const { store, id, table, finish } = setup()
    const files = [subtitleFile('a.vtt'), subtitleFile('b.vtt')]
    loadData(store, id, files, table)
    const next = addCandidate(store, 'next.mp4')
    await finish(files[0]!, subtitle(files[0]!))
    await finish(files[1]!, new Error('読み取れない'))
    expect(store.get().notices).toEqual([])
    expect(store.target(next)).toMatchObject({ pendingData: 0, data: { subtitles: [] } })
  })

  it('切り替えたセッションの結果と通知を捨てる', async () => {
    const { store, id, table, finish } = setup()
    store.acceptCandidate()
    const files = [subtitleFile('a.vtt'), subtitleFile('b.vtt')]
    loadData(store, id, files, table)
    addCandidate(store, 'next.mp4')
    store.acceptCandidate()
    const before = store.get()
    await finish(files[0]!, subtitle(files[0]!))
    await finish(files[1]!, new Error('読み取れない'))
    expect(store.get()).toBe(before)
  })
})
