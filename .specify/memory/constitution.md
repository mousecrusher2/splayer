# splayer Constitution

## Core Principles

### I. 静的サイト

- splayer は静的サイトでなければならない(MUST)。すなわち、サイトは事前に用意された
  静的ファイルだけで構成し、それらをそのまま配信することで成立しなければならない(MUST)。
- リクエストを受けて実行されるサーバーサイドのコードを、splayer の構成要素に
  含めてはならない(MUST NOT)。

本原則が定めるのは配信物の構成と配信方式である。静的ファイルを用意する手段(手書き、
ビルドツールによる生成など)と、ブラウザ上で実行されるコードについては、本原則では定めない。

### II. Cloudflare Workers

- splayer の配信には Cloudflare Workers を使用しなければならない(MUST)。
- 原則 I により、使用する Worker は静的アセットだけを配信するものとし、リクエストを受けて
  実行される Worker スクリプト(エントリポイント)を持たせてはならない(MUST NOT)。

### III. Cloudflare CLI

- splayer に関する Cloudflare の操作(Workers へのデプロイなど)には、Cloudflare CLI を
  使用しなければならない(MUST)。

本原則の Cloudflare CLI とは、Cloudflare が npm パッケージ `cf` として提供する CLI
(コマンド名は `cf` または `cloudflare`)を指す。Wrangler は Cloudflare CLI とは別のツールである。

## Governance

- **改定手続き**: 本憲章の改定は `.specify/memory/constitution.md` を更新して行い、同時に
  バージョンと最終改定日を更新しなければならない(MUST)。
- **バージョニング**: バージョンはセマンティックバージョニングに従う(MUST)。
  - MAJOR: 後方互換性のない、原則またはガバナンスの削除・再定義
  - MINOR: 原則またはセクションの追加、もしくは内容の実質的な拡張
  - PATCH: 意味を変えない明確化、表現の修正、誤字の修正
- **準拠の確認**: 実装計画の Constitution Check で、計画が Core Principles に適合することを
  確認しなければならない(MUST)。

**Version**: 1.1.0 | **Ratified**: 2026-12-25 | **Last Amended**: 2026-12-25
