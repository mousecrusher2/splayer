# Implementation Plan: ローカルメディアプレーヤー

**Branch**: `main`(Spec Kit の機能名 `001-local-media-player`) | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-local-media-player/spec.md`

## Summary

端末にある動画や音声をブラウザだけで再生する。ブラウザが最初に再生する音声を特定し、保存済みの
ラウドネスを照合する。結果がなく解析が有効なら、再生前に音声全体を測る。-24 LUFS を超える場合だけ
最初から一定量だけ音量を下げる。YouTube に近い操作と、yt-dlp で取得した heatmap、チャプター、字幕、
サムネイル、ストーリーボードの表示を備える。

再生は `<video>` に任せる。新規解析では Mediabunny で音声を少しずつ取り出し、WebCodecs で復号し、
Rust 製の WASM で ITU-R BS.1770 に従って計算する。補正の倍率を利用者の音量に掛けて `video.volume`
に設定する。変更できない環境だけ `GainNode` を使う。

## Technical Context

**Language/Version**: TypeScript 7.1(画面と制御)、Rust 1.101(ラウドネスの計算。WASM にする)

**Primary Dependencies**: React 19、Tailwind CSS 4、shadcn/ui(Base UI 版)、Mediabunny 1.66(音声の
取り出し)、Vite 8 と `oxc-transform-react`(ビルド、React Compiler)、
`wasm-pack`(WASM のビルド)、`cf` 1.4(配信)

**Package Manager**: pnpm 12

**Storage**: IndexedDB(解析結果、再生位置)、`localStorage`(設定)。メディア本体と付随する動画データは
セッションの終了時に破棄する

**Testing**: Vitest 5 と `cargo test`(単体)、Playwright 1.66(Chrome、Edge、Firefox の E2E)。ラウドネスは
EBU Tech 3341 の試験信号と、規格を直訳した検証用の実装で確かめる。ffmpeg はテスト用メディアの作成にだけ使う。
E2E テストは、画面の文と部品の名前を `src/components/messages.ts` から読む。ほかのテストの実行順に依存させず、
保存状態が要るテストは、そのテストの中で作る

**Target Platform**: 最新版のブラウザ。Windows の Chrome と Edge がファーストクラス、Windows の Firefox が
テスト対象。Android、Mac、iPhone、iPad は対応、WebKit2GTK は努力目標

**Project Type**: サーバー側の処理を持たない、1ページの静的 Web アプリケーション

**Performance Goals**: 利用者本人の Windows 端末で、同じ30分の Opus 素材を Chrome と Edge で
初めて開く場合と開き直す場合の全4通りで、待ち時間が気にならないこと(SC-002、SC-010)。
秒数には上限を設けない。字幕のずれは一時表示も含めて 0.5 秒以内(SC-008)

**Constraints**: 音量 100% で端末によるチャンネル変換前の出力を測る。初回もキャッシュ利用時も、
元が -24 LUFS を超えれば -24 LUFS ±0.5 LU、以下なら補正量 0 dB とする(SC-001)。解析時にファイルや
復号音声を丸ごとメモリに載せない。開いた後はオフラインで全機能が動く。ファイルの内容を外部に送らない

**Scale/Scope**: 利用者は1人、画面は1つ、同時に扱うメディアは1つ。30分までを確実に扱い、それより
長いものはベストエフォート

技術選定の根拠と試作での測定値は [research.md](./research.md) にまとめた。

## Constitution Check

[憲章 v1.1.0](../../.specify/memory/constitution.md) の3原則を調査開始前と設計完了後に確認した。

| 原則 | 確認すること | Phase 0 の前 | Phase 1 の後 |
|------|--------------|--------------|--------------|
| I. 静的サイト | 配信物と処理の実行場所 | 適合。再生、解析、保存は端末内 | 適合。`dist/` のみを配信し、解析 Worker と WASM もブラウザで実行 |
| II. Cloudflare Workers | 静的アセット専用 | 適合。Workers を使用 | 適合。`cloudflare.config.ts` に `entrypoint` を置かず、応答ヘッダーは `_headers` に定義 |
| III. Cloudflare CLI | Cloudflare の操作手段 | 適合。npm の `cf` を使用 | 適合。`pnpm exec cf deploy ./dist --dry-run` で確認し、配信も `cf` で行う |

両段階とも違反なし。実装後の配信物は [配信の確認](./quickstart.md#配信の確認) で別途検証する。

## Phase 0 調査結果

[調査記録](./research.md) の R1〜R15 で技術選定、代替案、試作の結果と確認方法を整理した。
R5 でブラウザの音声選択と復号の可否を分け、R7 でファイルの照合範囲、R9 で字幕の指定順、
R10 で操作の優先順位とフレーム送りの方法、R14 で再生開始の条件を確定した。音声の選択規則、全画面の `Esc`、
末尾の動作、フレーム送り、SC-011 の保存状態の引き継ぎは、3ブラウザの試作で確かめた。
NEEDS CLARIFICATION は残っていない。

## Phase 1 設計の要点

1. **セッションの入れ替え**: メディア、`<video>` 要素、動画データを1つにまとめる。新しいファイルは
   裏で読み込み、再生できると分かってから丸ごと入れ替える。非対応なら捨てるだけなので、元の再生は
   途切れない([data-model.md](./data-model.md))。
2. **再生する音声の特定**: ブラウザが最初に再生する音声を推定し、その音声だけを解析して補正する。ブラウザごとの
   対応表は持たず、実行時に `canPlayType` で尋ねる。ブラウザが再生に対応しない形式の音声の扱いは規定しない
   (FR-010、[R5](./research.md))。
3. **連続したラウドネスの計算**: 音声を先頭から順に復号し、フィルターの状態を途切れさせない。速くするための
   分割やヒストグラムは使わない。リサンプリングもせず、周波数ごとに求めた係数を使う
   ([research.md](./research.md) の R3)。
4. **記録の照合**: 名前、大きさ、更新日時、中身の一部が一致すれば照合範囲外の違いを許容する。
   再生位置は [FileId](./data-model.md#fileid) で引き継ぐ。解析結果は音声と計算方法の版も一致したときだけ
   再利用する。有効な結果があれば WebCodecs がなくても、オプトアウト中でも、通知せず補正する。
   新規解析が必要で解析機能がなければ補正されないことを伝え、すぐに再生する
   (FR-015〜FR-018、[Worker 契約](./contracts/loudness-worker.md))。
5. **再生開始**: 解析と追加データの両方が終わるまで再生、一時停止、シーク、長押し倍速を無視する。
   音量、速度、字幕などの変更は開始時に反映する。オプトアウトしたら待機を打ち切り、完了済みの結果だけを
   使う。前のセッションの完了通知は破棄する(FR-014、FR-038、FR-044、[状態遷移](./data-model.md))。
6. **操作**: キー、ポインター、ボタン、メディアキーは同じコマンドを呼ぶ。設定画面にフォーカスがある間は
   部品とブラウザに任せる。全画面での `Esc` は全画面だけを終了する。末尾での `,` は1フレーム戻って
   一時停止する。フレーム送りは番号で計算し、一時停止した時点で表示中のフレームに位置を揃える。Firefox が返す
   時刻と実際の表示がずれるためである(FR-019、FR-042、[画面と操作](./contracts/ui-operations.md)、[R10](./research.md))。
7. **字幕**: 同名なら読み込めた中で最後に指定した版だけを残す。選択中の字幕は現在位置で更新する。
   指定順と、希望言語がないときの一時表示を決める読み込み成功順を分ける
   (FR-024、FR-035、[入力ファイル](./contracts/input-files.md#4-字幕))。
8. **React Compiler**: `oxc-transform-react` で有効にする。描画中に `<video>` の状態を直接読まず、
   小さなストアを通す([R13](./research.md))。
9. **切断への備え**: 初回に Worker と WASM も読み込み、切断後の解析の中止とやり直しに備える
   ([配信契約](./contracts/deployment.md))。

検証手順と合否の判定は [quickstart.md](./quickstart.md) にまとめる。

## 主なリスク

| リスク | 対応 |
|--------|------|
| 音声の選択規則がブラウザの更新で変わる | 2音声の合成素材で、実際の出力、解析対象、キャッシュのキー、通知を照合する |
| 解析の速さが、利用者の端末や実際の動画では試作より遅い | 解析ができた時点で、SC-010 の確認を先に行う。遅い場合も、結果が変わらない改善(コピーの削減など)だけを行う |
| shadcn/ui の部品が、独自のキー処理やスタイルの挿入で仕様や CSP と衝突する | 試作で両立を確認した組み合わせを使い、E2E テストで CSP の違反がないことも確かめる |
| `oxc-transform-react` は実験的で、出力に誤りがありうる | 版を固定し、ビルド後の配信物を E2E テストで確かめる。問題があれば `compiler` を無効にするだけで外せる |
| フレームの時刻の返し方がブラウザで異なり、`,` と `.` が1フレームにならない | フレーム番号を焼き込んだ素材の E2E テストを3ブラウザで行う |
| `cf` は新しく、仕様が変わりうる | バージョンを固定し、配信の前に `--dry-run` で確かめる |
| テスト対象外の環境(Mac、iPhone、Android)の不具合に気づけない | 機能の有無で処理を分け、制約を記録する。動作は保証しない |

## Project Structure

### Documentation (this feature)

```text
specs/001-local-media-player/
├── spec.md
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
└── tasks.md                  # 進行中の変更のタスク。終えたら空にする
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
.cargo/config.toml   # WASM の SIMD 設定
crates/
└── loudness/       # BS.1770 の計算(Rust)
public/
├── _headers
└── licenses-wasm.txt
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

ユーザーストーリーの優先度に沿って進める。土台の作成中は導入済みの検査を使い、空の画面が動いた時点で
型検査、静的検査、ビルドと配信の試行を一通り行う。各ストーリーでは先にテストを書いて失敗を確認してから、
独立した処理を並行して実装する。

1. **土台**: pnpm、ビルド(Vite、React Compiler、WASM)、Tailwind と shadcn/ui、テスト、`cf` の設定、応答ヘッダー
2. **US1 再生**: ファイルの指定、セッション、操作部、設定と再生位置の保存
3. **US2 補正**: 音声の選択、解析、補正。ここで30分のファイルの待ち時間を確かめる
4. **US3 操作**: キー、マウス、タッチ、メディアキー
5. **US4 キャッシュ**: 解析結果の保存と再利用
6. **US5〜US7 yt-dlp のデータ**: heatmap とチャプター、ストーリーボード、字幕、サムネイル
7. **仕上げ**: 切断後の動作、全プロジェクトの E2E、実機での操作と待ち時間の確認

### ストーリーをまたぐ受け入れ条件

先に単体で実装できる処理も、以下の組み合わせが動作した時点で受け入れを判定する。

| 対象 | 確認に必要な機能 |
|------|------------------|
| US2・US4 | 初回と再利用時の出力を測り、解析機能を無効にした Firefox でも記録の有無を切り替える |
| US3 | US2 の設定画面と動画本体のフレームレートを組み込み、末尾操作と全画面の `Esc` を確認する |
| US5 | US3 のキー操作と接続してチャプター移動を確認する |
| US6 | US3 の `c`、US2 の解析、US5 の heatmap と組み合わせ、US1-13、US2-10、US2-13、US6-1〜8 を確認する |
| US7 | US2 の解析待ちと US5 の情報ファイルの読み込みを組み合わせ、画像の表示と詳細情報の非表示を確認する |

## Complexity Tracking

憲章への違反がないため、記載する事項はない。
