import { useSyncExternalStore } from 'react'
import { loadSettings, type Settings, saveSettings } from '@/storage/settings'
import type { Candidate, Notice, Session } from './types'

/** 画面が読む値。再生位置のように細かく変わる値は入れない(research.md の R13)。 */
export type PlayerState = Readonly<{
  /** ファイルを開いていなければ `null`。 */
  session: Session | null
  candidate: Candidate | null
  settings: Settings
  notices: readonly Notice[]
  /** キー操作の一覧を開いているか。 */
  keyHelpOpen: boolean
}>

type DataFields = Pick<Candidate, 'data' | 'pendingData' | 'nextInputOrder'>

export class Store {
  #state: PlayerState
  #nextId = 1
  readonly #listeners = new Set<() => void>()
  readonly #save: (settings: Settings) => void

  constructor(settings: Settings, save: (settings: Settings) => void = () => {}) {
    this.#state = { session: null, candidate: null, settings, notices: [], keyHelpOpen: false }
    this.#save = save
  }

  readonly get = (): PlayerState => this.#state

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #set(patch: Partial<PlayerState>): void {
    this.#state = { ...this.#state, ...patch }
    for (const listener of [...this.#listeners]) listener()
  }

  /** セッションと候補、通知に共通の通し番号。 */
  nextId(): number {
    return this.#nextId++
  }

  updateSettings(patch: Partial<Settings>): void {
    const settings = { ...this.#state.settings, ...patch }
    this.#save(settings)
    this.#set({ settings })
  }

  setCandidate(candidate: Candidate | null): void {
    this.#set({ candidate })
  }

  /** 候補を受け入れ、データごと新しいセッションにする。前のセッションの後始末は呼び出し側が行う。 */
  acceptCandidate(): Session {
    const { candidate } = this.#state
    if (!candidate) throw new Error('受け入れる候補がありません')
    const session: Session = {
      ...candidate,
      fileId: null,
      track: null,
      videoFps: null,
      measuredDuration: null,
      loudness: { kind: 'pending' },
      selectedSubtitle: null,
      phase: 'preparing',
    }
    this.#set({ session, candidate: null })
    return session
  }

  closeSession(): void {
    this.#set({ session: null })
  }

  /** `id` のセッションが今も続いていれば返す。 */
  session(id: number): Session | null {
    const { session } = this.#state
    return session?.id === id ? session : null
  }

  /** すでに終わったセッションへの変更は捨てる。 */
  updateSession(id: number, patch: Partial<Omit<Session, 'id'>>): void {
    const session = this.session(id)
    if (session) this.#set({ session: { ...session, ...patch } })
  }

  /** 動画データの受け取り先。候補とセッションのどちらでも、同じ `id` で見つかる。 */
  target(id: number): Candidate | Session | null {
    const { candidate } = this.#state
    return candidate?.id === id ? candidate : this.session(id)
  }

  updateTarget(id: number, update: (target: DataFields) => Partial<DataFields>): void {
    const { candidate } = this.#state
    if (candidate?.id === id) {
      this.#set({ candidate: { ...candidate, ...update(candidate) } })
      return
    }
    const session = this.session(id)
    if (session) this.#set({ session: { ...session, ...update(session) } })
  }

  setKeyHelp(open: boolean): void {
    this.#set({ keyHelpOpen: open })
  }

  addNotice(notice: Omit<Notice, 'id'>): void {
    this.#set({ notices: [...this.#state.notices, { ...notice, id: this.nextId() }] })
  }

  removeNotice(id: number): void {
    this.#set({ notices: this.#state.notices.filter((notice) => notice.id !== id) })
  }
}

export const store = new Store(loadSettings(), saveSettings)

/** `select` は、変更がない間は同じ値を返すものに限る。 */
export function usePlayer<T>(select: (state: PlayerState) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()))
}
