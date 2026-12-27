import { imageSize } from './image-size'
import type { Reader } from './readers'

/** サムネイルを読み取る。 */
export const readThumbnail: Reader = async (file) => ({
  kind: 'thumbnail',
  blob: file,
  ...(await imageSize(file)),
})
