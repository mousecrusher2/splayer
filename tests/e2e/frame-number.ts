import type { Page } from '@playwright/test'

/** 素材に焼き込んだ番号の桁数。tests/fixtures/generate.mjs と揃える。 */
const frameBits = 16

/** 画面のスクリーンショットから、表示しているフレームの番号を読む。 */
export async function readFrameNumber(page: Page): Promise<number> {
  const box = await page.evaluate(() => {
    const video = document.querySelector('video')
    if (!video) throw new Error('動画がありません')
    const { x, y, width, height } = video.getBoundingClientRect()
    const scale = Math.min(width / video.videoWidth, height / video.videoHeight)
    const drawn = { width: video.videoWidth * scale, height: video.videoHeight * scale }
    return { x: x + (width - drawn.width) / 2, y: y + height / 2, width: drawn.width, height: 4 }
  })
  const image = await page.screenshot({ clip: box })
  return page.evaluate(
    async ([base64, bits]) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('画像を読めません')
      context.drawImage(bitmap, 0, 0)
      let number = 0
      for (let bit = 0; bit < bits; bit += 1) {
        const x = Math.floor(((bit + 0.5) * bitmap.width) / bits)
        const [red = 0] = context.getImageData(x, Math.floor(bitmap.height / 2), 1, 1).data
        if (red > 60 && red < 195) throw new Error(`帯の色を読めません: ${red}`)
        if (red >= 195) number += 2 ** bit
      }
      return number
    },
    [image.toString('base64'), frameBits] as const,
  )
}
