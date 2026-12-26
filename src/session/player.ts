import { createCommands } from '@/controls/commands'
import { createLoudnessClient } from '@/loudness/client'
// 開いた後は通信できないため、Worker は本体に埋め込む(research.md の R12)。
import LoudnessWorker from '@/loudness/worker?worker&inline'
import { Opener } from './open-files'
import { store } from './store'

const opener = new Opener(store, {
  createClient: () => createLoudnessClient(() => new LoudnessWorker()),
})

export const openFiles = opener.open
export const commands = createCommands(store, opener.current)
