import { mkdirSync, writeFileSync } from 'node:fs'
import type { Reporter, TestCase } from '@playwright/test/reporter'

/** 実行したブラウザの種類と版を、結果の末尾と `test-results/browsers.json` に残す(quickstart.md)。 */
export default class BrowserReporter implements Reporter {
  readonly #versions = new Map<string, Set<string>>()

  onTestEnd(test: TestCase) {
    const project = test.parent.project()?.name ?? '(不明)'
    for (const annotation of test.annotations) {
      if (annotation.type !== 'browser' || !annotation.description) continue
      const versions = this.#versions.get(project) ?? new Set()
      versions.add(annotation.description)
      this.#versions.set(project, versions)
    }
  }

  onEnd() {
    if (this.#versions.size === 0) return
    const summary = Object.fromEntries([...this.#versions].map(([name, versions]) => [name, [...versions]]))
    mkdirSync('test-results', { recursive: true })
    writeFileSync('test-results/browsers.json', `${JSON.stringify(summary, null, 2)}\n`)
    for (const [name, versions] of Object.entries(summary)) console.log(`${name}: ${versions.join(', ')}`)
  }
}
