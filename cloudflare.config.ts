import { defineConfig } from 'cf/config'

// 静的アセットだけを配信する。entrypoint、バインディング、コンテナは書かない(憲章の原則 I、II)。
export default defineConfig({
  worker: {
    name: 'splayer',
    compatibilityDate: '2026-12-26',
  },
})
