# Contract: 配信

憲章の原則 I〜III を満たすための、配信物と手順の取り決め。

## 配信物

- [Cloudflare CLI のディレクトリ配信](https://developers.cloudflare.com/cf/projects/) で `dist/` の静的ファイルだけを配信する。
  `dist/` にテスト用メディア、個人のファイル、ブラウザの保存状態を入れない。
- `cloudflare.config.ts` に `entrypoint`、バインディング、コンテナを書かない。
- 動的 `import` を使わない。解析 Worker は本体の JavaScript に、WASM は base64 で Worker に埋め込む(SC-005)。
- ライセンス表記を含める。本体の分は Vite が `licenses.md` に、Worker に埋め込む Mediabunny(MPL-2.0)の分は
  `vite.config.ts` のプラグインが `licenses-worker.md` に書き出す。Rust のクレートの分は `public/licenses-wasm.txt` に置く。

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
| Cloudflare へのログイン | `pnpm cf:login` |
| 配信の確認 | `pnpm cf:check`(ビルドして `cf deploy ./dist --dry-run`) |
| 配信 | `pnpm cf:deploy`(ビルドして `cf deploy ./dist`) |

Cloudflare に対する操作は `cf` だけで行い、Wrangler は使わない。`--dry-run` の出力で静的アセットだけが
対象であることを確認する。実際の配信は利用者の指示と `pnpm cf:login` の後に行う。

## 応答ヘッダー(`public/_headers`)

すべてのパスに次を付ける。

```text
/*
  Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; media-src blob:; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
```

`public/_headers` をビルド時に `dist/_headers` に含め、[Workers の静的アセットの応答ヘッダー](https://developers.cloudflare.com/workers/static-assets/headers/)
と同じ設定を `vite preview` にも適用する。[`connect-src 'none'`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src)
で `fetch` などの通信を禁止する。入力ファイル中の URL は照合用の文字列に限り、読み込み先にしない。
E2E では CSP 違反と実際のリクエストを別々に監視し、外部通信や、ファイル指定によって発生する
HTTP リクエストがないことを確認する(FR-004)。

`'wasm-unsafe-eval'` は WASM の実行だけを許可し、JavaScript の `eval` は許可しない。

`style-src` に `'unsafe-inline'` を加えない。Base UI の `CSPProvider` に `disableStyleElements` を指定し、`<style>` を
挿入する部品(shadcn の Vite ひな型の `ThemeProvider` など)は使わない。フォントは端末のものを使う。
