import { describe, expect, it } from 'vitest'
import { classify, type FileKind } from '@/input/classify'

const cases: [string, FileKind][] = [
  ['動画 [id].live_chat.json', 'ignored'],
  ['動画 [id].description', 'ignored'],
  ['動画 [id].info.json', 'info'],
  ['a.ja.vtt', 'subtitle'],
  ['a.ja.srt', 'subtitle'],
  ['a.ja.ttml', 'subtitle'],
  ['a.ja.srv1', 'subtitle'],
  ['a.ja.srv2', 'subtitle'],
  ['a.ja.srv3', 'subtitle'],
  ['a.ja.json3', 'subtitle'],
  ['a.mhtml', 'storyboard'],
  ['a.jpg', 'thumbnail'],
  ['a.jpeg', 'thumbnail'],
  ['a.webp', 'thumbnail'],
  ['a.png', 'thumbnail'],
  ['a.mp4', 'media'],
  ['a.webm', 'media'],
  ['a.m4a', 'media'],
  ['a.json', 'media'],
  ['拡張子なし', 'media'],
  ['vtt', 'media'],
  ['a.vtt.mp4', 'media'],
]

describe('ファイルの種類の判別', () => {
  it.each(cases)('%s は %s', (name, kind) => {
    expect(classify(name)).toBe(kind)
  })

  it.each(cases)('%s は大文字でも %s', (name, kind) => {
    expect(classify(name.toUpperCase())).toBe(kind)
  })
})
