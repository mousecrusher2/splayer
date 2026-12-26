import { describe, expect, it } from 'vitest'
import { defaultSettings, loadSettings, parseSettings, saveSettings } from '@/storage/settings'

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  } as Storage
}

const throwingStorage = {
  getItem() {
    throw new DOMException('denied', 'SecurityError')
  },
  setItem() {
    throw new DOMException('full', 'QuotaExceededError')
  },
} as unknown as Storage

describe('設定の読み書き', () => {
  it('保存がなければ初期値を使う', () => {
    expect(loadSettings(memoryStorage())).toEqual(defaultSettings)
  })

  it('保存した値を読み戻す', () => {
    const storage = memoryStorage()
    const settings = {
      ...defaultSettings,
      volume: 0.35,
      muted: true,
      rate: 1.75,
      captionsOn: true,
      captionLang: 'zh-Hans',
      analyzeLoudness: false,
      doubleTapSeconds: 30,
    }
    saveSettings(settings, storage)
    expect(loadSettings(storage)).toEqual(settings)
  })

  it.each([
    ['volume', -0.1],
    ['volume', 1.1],
    ['volume', '1'],
    ['volume', null],
    ['muted', 1],
    ['rate', 0],
    ['rate', 2.25],
    ['rate', 1.1],
    ['captionsOn', 'true'],
    ['captionLang', 5],
    ['captionLang', ''],
    ['captionLang', 'not a tag'],
    ['analyzeLoudness', null],
    ['doubleTapSeconds', 0],
    ['doubleTapSeconds', 1.5],
  ])('不正な %s(%j)だけを初期値に戻す', (key, value) => {
    const valid = { ...defaultSettings, volume: 0.5, rate: 1.5, doubleTapSeconds: 20 }
    const stored = JSON.stringify({ ...valid, [key]: value })
    expect(parseSettings(stored)).toEqual({
      ...valid,
      [key]: defaultSettings[key as keyof typeof defaultSettings],
    })
  })

  it('知らない項目を持ち込まない', () => {
    expect(parseSettings(JSON.stringify({ ...defaultSettings, extra: 1 }))).toEqual(defaultSettings)
  })

  it.each(['{', '1', 'null', '[]', JSON.stringify({ ...defaultSettings, version: 2, volume: 0.5 })])(
    '読めない値(%s)では初期値を使う',
    (json) => {
      expect(parseSettings(json)).toEqual(defaultSettings)
    },
  )

  it('保存できない環境でも例外を出さない', () => {
    expect(loadSettings(throwingStorage)).toEqual(defaultSettings)
    expect(() => saveSettings(defaultSettings, throwingStorage)).not.toThrow()
    expect(loadSettings(null)).toEqual(defaultSettings)
    expect(() => saveSettings(defaultSettings, null)).not.toThrow()
  })
})
