# Quickstart: 動作の確認

実装後に、機能が仕様どおりに動くことを確かめる手順。

## 前提

- Node.js(`cf` が対応する LTS の最新版、または最新版)
- Windows の Chrome、Edge、Firefox の最新版
- pnpm 12
- Rust(`wasm32-unknown-unknown` ターゲット)と `wasm-pack`
- ffmpeg(テスト用メディアの作成。ラウドネスの基準には使わない)
- yt-dlp(実際のデータでの確認)

## 準備

```sh
pnpm install --frozen-lockfile
pnpm build:wasm    # ラウドネスの計算をビルドする
pnpm fixtures      # tests/fixtures/generated/ にテスト用ファイルを作る
pnpm dev
```

## 自動テスト

```sh
pnpm check         # 型検査と Biome
pnpm test          # Vitest と cargo test
pnpm test:e2e      # Playwright(Chrome、Edge、Firefox)
```

すべて成功すること。E2E テストは、React Compiler を通したビルド後の配信物に対して行う。ブラウザごとの E2E は `pnpm test:e2e --project=chrome` のように分けて動かせる。

| 対象 | 主な確認 | 根拠 |
|------|----------|------|
| ラウドネス | [解析の検証の基準](./contracts/loudness-worker.md#検証の基準) | SC-001 |
| WebCodecs なし | WebCodecs を無効にした Firefox で、補正されないことが表示され、待たずに元の音量で再生される | SC-011 |
| 解析を待つ間の操作 | 再生とシークは効かず、音量などの変更は再生開始の時点から反映される | FR-044 |
| 補正されない通知 | 表にない周波数では周波数とともに出て、自動で消える。オプトアウト中は出ない | FR-015、FR-043 |
| 音声の選択 | 2つの音声のうち、実際に鳴るほうを解析する | FR-010 |
| 入力ファイル | [判別と読み取りの規則](./contracts/input-files.md) | SC-007 |
| 操作 | FR-019 と FR-021 の表の全行 | SC-004 |
| 切り替え | 非対応のファイルを指定しても、元の再生と字幕が続く | FR-005 |
| CSP | 全操作を通して、違反が1件もない | FR-004 |
| 全画面 | 速度、字幕、通知が全画面のままで見えて操作できる | FR-040 |
| 切断 | 開いた後にネットワークを切り、解析、中止、再解析ができる | SC-005 |
| 自動再生の拒否 | 再生ボタンを1回押すと、再解析せずに予定の位置と音量で始まる | FR-003 |

## 手動の確認

### 実際のデータ

```sh
yt-dlp --write-info-json --write-thumbnail --write-subs --write-auto-subs --sub-langs "ja,en" <動画の URL>
yt-dlp -f sb0 <動画の URL>
```

できたファイルをまとめて splayer にドロップする。

1. 解析の進み具合が出た後、補正された音量で再生が始まる。
2. シークバーの上に heatmap、シークバーにチャプターの区切りが出る。
3. シークバーを指すと、時刻、チャプター名、画像が出る。
4. `c` で字幕が出て、操作部が出ている間も隠れない。
5. タイトルや説明文などは、画面に出ない。

2つ目のコマンドで `.info.json` を書き直さないこと。書き直すと `fps` が画像の間隔に変わる
([research.md の R8](./research.md))。

### 待ち時間(SC-002、SC-010)

利用者本人が、30分の同じファイル(音声は Opus)で次の4通りを試す。

| ブラウザ | 初めて開く | 開き直す |
|----------|------------|----------|
| Chrome | | |
| Edge | | |

4通りすべてで待ち時間が気にならなければ合格とする。

### 自動化できない操作

- キーボードのメディアキー(再生/一時停止、停止)
- タッチ画面での長押しとダブルタップ
- 使えなかった操作は、理由を
  [例外の表](./contracts/ui-operations.md#6-ブラウザの制約による例外)に書く

## 配信の確認

```sh
pnpm build
pnpm exec cf deploy ./dist --dry-run
```

「Preparing an assets-only deployment」と出て、エラーなく終わること。実際の配信は
[contracts/deployment.md](./contracts/deployment.md) に従う。
