/** 画像を復号して画素数を調べる。復号できなければ例外を投げる。 */
export async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(blob)
  // 閉じると大きさが 0 になるため、先に読む。
  const { width, height } = bitmap
  bitmap.close()
  return { width, height }
}
