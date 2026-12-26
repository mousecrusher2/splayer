import { createCommands } from '@/controls/commands'
import { Opener } from './open-files'
import { store } from './store'

const opener = new Opener(store)

export const openFiles = opener.open
export const commands = createCommands(store, opener.current)
