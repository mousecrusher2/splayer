# Implementation Plan: ローカルメディアプレーヤー

**Branch**: `main`(専用ブランチは作成していない) | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-local-media-player/spec.md`

## Summary

端末にある動画や音声を、サーバーに送らずブラウザだけで再生するプレーヤーを作る。再生前に音声全体の
ラウドネスを測り、-24 LUFS より大きければ音量を下げる。YouTube に近い操作と、yt-dlp で取得した
heatmap、チャプター、字幕、サムネイル、ストーリーボードの表示を備える。

再生はブラウザの `<video>` に任せる。解析では、Mediabunny で音声だけを少しずつ取り出し、WebCodecs で
復号して、Rust 製の WASM で計算する。計算は ITU-R BS.1770 に従い、近似を加えない。30分のファイルの解析は、
試作では Chrome と Edge で3〜5秒、Firefox で約12秒だった。補正は音量を下げるだけなので、`video.volume` に
掛け合わせて適用する。

## Technical Context

**Language/Version**: TypeScript 7.1(画面と制御)、Rust 1.101(ラウドネスの計算。WASM にする)

**Primary Dependencies**: React 19、Tailwind CSS 4、shadcn/ui(Base UI 版)、Mediabunny 1.66(音声の
取り出し)、Vite 8 と `oxc-transform-react`(ビルド、React Compiler)、
`wasm-pack`(WASM のビルド)、`cf` 1.4(配信)

**Package Manager**: pnpm 12

**Storage**: IndexedDB(解析結果、再生位置)、`localStorage`(設定)

**Testing**: Vitest 5 と `cargo test`(単体)、Playwright 1.66(Chrome、Edge、Firefox の E2E)。ラウドネスは
EBU Tech 3341 の試験信号と、規格を直訳した検証用の実装で確かめる。ffmpeg はテスト用メディアの作成にだけ使う

**Target Platform**: 最新版のブラウザ。Windows の Chrome と Edge がファーストクラス、Windows の Firefox が
テスト対象。Android、Mac、iPhone、iPad は対応、WebKit2GTK は努力目標

**Project Type**: サーバー側の処理を持たない、1ページの静的 Web アプリケーション

**Performance Goals**: 30分のファイルの初回の待ち時間と、開き直したときの待ち時間が、利用者に
とって気にならない(SC-002、SC-010)。字幕のずれは 0.5 秒以内(SC-008)

**Constraints**: 出力のラウドネスは -24 LUFS ±0.5 LU。ファイル全体をメモリに載せない。開いた後は
オフラインで全機能が動く。ファイルの内容を外部に送らない

**Scale/Scope**: 利用者は1人、画面は1つ、同時に扱うメディアは1つ。30分までを確実に扱い、それより
長いものはベストエフォート

未解決の NEEDS CLARIFICATION はない。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 確認すること | Phase 0 の前 | Phase 1 の後 |
|------|--------------|--------------|--------------|
| I. 静的サイト | 事前に作った静的ファイルだけで成り立ち、サーバー側のコードがない | 適合 | 適合: `dist/` だけを配信し、処理はすべてブラウザで行う |
| II. Cloudflare Workers | Workers で配信し、Worker スクリプトを持たない | 適合 | 適合: `cloudflare.config.ts` に `entrypoint` を書かない |
| III. Cloudflare CLI | Cloudflare の操作に `cf` を使う | 適合 | 適合: `cf deploy ./dist` を使う。`--dry-run` でアセット専用の配信になることを確認した |

違反はない。

## 設計の要点

1. **セッションの入れ替え**: メディア、`<video>` 要素、動画データを1つにまとめる。新しいファイルは
   裏で読み込み、再生できると分かってから丸ごと入れ替える。非対応なら捨てるだけなので、元の再生は
   途切れない([data-model.md](./data-model.md))。
2. **解析する音声の特定**: ブラウザが選ぶ音声は、MP4 の有効フラグの扱いなどが Chrome と Firefox で
   異なる。実測した規則で求め、E2E テストで監視する([research.md](./research.md) の R5)。
3. **連続したラウドネスの計算**: 音声を先頭から順に復号し、フィルターの状態を途切れさせない。速くするための
   分割やヒストグラムは使わない。リサンプリングもせず、周波数ごとに求めた係数を使う
   ([research.md](./research.md) の R3)。
4. **復号は WebCodecs だけ、計算は WASM**: WebCodecs がない環境(Android の Firefox など)では補正をあきらめ、
   その旨を伝えて元の音量で再生する
   ([contracts/loudness-worker.md](./contracts/loudness-worker.md))。
5. **操作の一本化**: キー、ポインター、ボタン、メディアキーは同じコマンドを呼ぶ。キーは shadcn/ui の部品より
   先に受け取る([contracts/ui-operations.md](./contracts/ui-operations.md))。
6. **React Compiler**: `oxc-transform-react` で有効にする。描画中に `<video>` の状態を直接読まず、小さなストアを
   通す([research.md](./research.md) の R13)。
7. **切断への備え**: 遅延読み込みをせず、Worker と WASM も本体に埋め込む
   ([contracts/deployment.md](./contracts/deployment.md))。

## 主なリスク

| リスク | 対応 |
|--------|------|
| 音声の選択規則がブラウザの更新で変わる | 2つの音声を入れたファイルの E2E テストで検出する |
| 解析の速さが、利用者の端末や実際の動画では試作より遅い | 解析ができた時点で、SC-010 の確認を先に行う。遅い場合も、結果が変わらない改善(コピーの削減など)だけを行う |
| shadcn/ui の部品が、独自のキー処理やスタイルの挿入で仕様や CSP と衝突する | 試作で両立を確認した組み合わせを使い、E2E テストで CSP の違反がないことも確かめる |
| `oxc-transform-react` は実験的で、出力に誤りがありうる | 版を固定し、ビルド後の配信物を E2E テストで確かめる。問題があれば `compiler` を無効にするだけで外せる |
| `cf` は新しく、仕様が変わりうる | バージョンを固定し、配信の前に `--dry-run` で確かめる |
| テスト対象外の環境(Mac、iPhone、Android)の不具合に気づけない | 機能の有無で処理を分け、制約を記録する。動作は保証しない |

## 仕様との差

WebCodecs がない環境で補正をしないことは、利用者の判断による。一方、`spec.md` の Assumptions は「補正が必要な
音声に FR-010 の補正ができないこと」を致命的な欠落と定め、例外を FR-039 の音声形式に限っている。Android の
Firefox は FR-033 の「対応」に含まれるため、例外に「WebCodecs がない環境」を加える改定が必要である。

## Project Structure

### Documentation (this feature)

```text
specs/001-local-media-player/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── input-files.md        # 入力ファイルの判別と読み取り
│   ├── loudness-worker.md    # 解析 Worker とのやり取り
│   ├── k-weighting/          # 周波数ごとの係数と、それを求めるスクリプト
│   ├── ui-operations.md      # 操作と表示
│   └── deployment.md         # 配信物と手順
├── checklists/
└── tasks.md                  # /speckit-tasks が作成する
```

### Source Code (repository root)

```text
index.html
package.json
pnpm-lock.yaml
pnpm-workspace.yaml
components.json       # shadcn/ui の設定
tsconfig.json
vite.config.ts
playwright.config.ts
biome.json
cloudflare.config.ts
rust-toolchain.toml
Cargo.toml
Cargo.lock
crates/
└── loudness/       # BS.1770 の計算(Rust)
public/
└── _headers
src/
├── main.tsx
├── index.css       # Tailwind とテーマの変数
├── session/        # セッション、状態の遷移、ファイルを開く手順
├── input/          # 種類の判別、指定の検証、FileId
├── metadata/       # .info.json、ストーリーボード、サムネイル
│   └── subtitles/  # 形式ごとの読み取り、表示する字幕の決定
├── loudness/       # WASM の読み込み、音声の選択、Worker
├── playback/       # 補正の適用、フレーム送り、全画面、メディアキー
├── storage/        # 設定、解析結果、再生位置
├── controls/       # コマンド、キー操作、ポインター操作
├── components/     # プレーヤーの画面の部品、表示する文
│   └── ui/         # shadcn/ui が生成する部品
└── lib/            # shadcn/ui の補助関数
tests/
├── unit/           # src/ と同じ構成。検証用のラウドネスの実装も置く
├── e2e/            # ユーザーストーリーごと
└── fixtures/       # 生成スクリプトと、手書きの小さな見本
```

**Structure Decision**: サーバーがなく画面も1つなので、1つのプロジェクトとする。`loudness`、`input`、
`metadata` は画面に依存させず、単体テストで確かめる。テスト用のメディアは ffmpeg で作り、YouTube から
取得したものはリポジトリに入れない。

## 実装の順序

ユーザーストーリーの優先度に沿って進め、各段階で動くものを確かめる。

1. **土台**: pnpm、ビルド(Vite、React Compiler、WASM)、Tailwind と shadcn/ui、テスト、`cf` の設定、応答ヘッダー
2. **US1 再生**: ファイルの指定、セッション、操作部、設定と再生位置の保存
3. **US2 補正**: 音声の選択、解析、補正。ここで30分のファイルの待ち時間を確かめる
4. **US3 操作**: キー、マウス、タッチ、メディアキー
5. **US4 キャッシュ**: 解析結果の保存と再利用
6. **US5〜US7 yt-dlp のデータ**: heatmap とチャプター、ストーリーボード、字幕、サムネイル
7. **仕上げ**: 切断時の動作、全ブラウザの E2E、手動の確認

## Complexity Tracking

憲章への違反がないため、記載する事項はない。
