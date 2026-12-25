# Contract: 配信

憲章の原則 I〜III を満たすための、配信物と手順の取り決め。

## 配信物

- `dist/` にある静的ファイルだけを配信する。
- `cloudflare.config.ts` に `entrypoint`、バインディング、コンテナを書かない。
- 動的 `import` を使わない。解析 Worker は本体の JavaScript に、WASM は base64 で Worker に埋め込む(SC-005)。
- Mediabunny と Symphonia(MPL-2.0)、`opus-decoder`(MIT)などのライセンス表記を含める。

## 設定

`cloudflare.config.ts` は、次の2項目だけを持つ。

| 項目 | 値 |
|------|----|
| `worker.name` | `splayer` |
| `worker.compatibilityDate` | 初めて配信する日付 |

`package.json` は `"type": "module"` とし、`cf` を devDependency に含める。`.cloudflare/` と `dist/` は
Git に含めない。

パッケージ管理には pnpm を使い、`pnpm-lock.yaml` をコミットする。`package.json` の `packageManager` で版を固定する。
`pnpm-workspace.yaml` の `allowBuilds` で、`workerd` のビルドスクリプトを不許可(`false`)と明示する。

Rust の版は `rust-toolchain.toml` で固定し、`Cargo.lock` をコミットする。WASM の生成物は Git に含めない。
`oxc-transform-react` は実験的なので、範囲指定をせず1つの版に固定する。

## コマンド

| 目的 | コマンド |
|------|----------|
| 導入 | `pnpm install --frozen-lockfile` |
| 開発 | `pnpm dev`(Vite) |
| WASM のビルド | `pnpm build:wasm`(`wasm-pack`) |
| ビルド | `pnpm build`(WASM、型検査、Vite の順にビルド) |
| 配信の確認 | `pnpm build && pnpm exec cf deploy ./dist --dry-run` |
| 配信 | `pnpm build && pnpm exec cf deploy ./dist` |

Cloudflare に対する操作は `cf` だけで行い、Wrangler は使わない。配信には利用者による `cf auth login` が
必要である。

## 応答ヘッダー(`public/_headers`)

すべてのパスに次を付ける。

```text
/*
  Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; media-src blob:; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
```

`connect-src 'none'` により、指定されたファイルの内容を外部に送れない(FR-004)。E2E テストは、同じ
ヘッダーを付けた状態で行い、CSP の違反が1件もないことを確かめる。

`'wasm-unsafe-eval'` は WASM の実行だけを許可し、JavaScript の `eval` は許可しない。

`style-src` に `'unsafe-inline'` を加えない。Base UI の `CSPProvider` に `disableStyleElements` を指定し、`<style>` を
挿入する部品(shadcn の Vite ひな型の `ThemeProvider` など)は使わない。フォントは端末のものを使う。
