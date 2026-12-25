# Contract: 配信

憲章の原則 I〜III を満たすための、配信物と手順の取り決め。

## 配信物

- `dist/` にある静的ファイルだけを配信する。
- `cloudflare.config.ts` に `entrypoint`、バインディング、コンテナを書かない。
- 動的 `import` を使わない。解析 Worker は本体の JavaScript に埋め込む(SC-005)。
- Mediabunny(MPL-2.0)などのライセンス表記を含める。

## 設定

`cloudflare.config.ts` は、次の2項目だけを持つ。

| 項目 | 値 |
|------|----|
| `worker.name` | `splayer` |
| `worker.compatibilityDate` | 初めて配信する日付 |

`package.json` は `"type": "module"` とし、`cf` を devDependency に含める。`.cloudflare/` と `dist/` は
Git に含めない。

## コマンド

| 目的 | コマンド |
|------|----------|
| 開発 | `npm run dev`(Vite) |
| ビルド | `npm run build`(型検査と Vite のビルド) |
| 配信の確認 | `npm run build && npx cf deploy ./dist --dry-run` |
| 配信 | `npm run build && npx cf deploy ./dist` |

Cloudflare に対する操作は `cf` だけで行い、Wrangler は使わない。配信には利用者による `cf auth login` が
必要である。

## 応答ヘッダー(`public/_headers`)

すべてのパスに次を付ける。

```text
/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
```

`connect-src 'none'` により、指定されたファイルの内容を外部に送れない(FR-004)。E2E テストは、同じ
ヘッダーを付けた状態で行う。
