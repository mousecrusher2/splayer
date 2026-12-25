# Quickstart: 動作の確認

実装後に、機能が仕様どおりに動くことを確かめる手順。

## 前提

- Node.js(`cf` が対応する LTS の最新版、または最新版)
- Windows の Chrome、Edge、Firefox の最新版
- ffmpeg(テスト用ファイルの生成)
- yt-dlp(実際のデータでの確認)

## 準備

```sh
npm ci
npm run fixtures   # tests/fixtures/generated/ にテスト用ファイルを作る
npm run dev
```

## 自動テスト

```sh
npm run check      # 型検査と Biome
npm test           # Vitest
npm run test:e2e   # Playwright(Chrome、Edge、Firefox)
```

すべて成功すること。ブラウザごとの E2E は `npm run test:e2e -- --project=chrome` のように分けて動かせる。

| 対象 | 主な確認 | 根拠 |
|------|----------|------|
| ラウドネス | [解析の検証の基準](./contracts/loudness-worker.md#検証の基準) | SC-001 |
| 音声の選択 | 2つの音声のうち、実際に鳴るほうを解析する | FR-010 |
| 入力ファイル | [判別と読み取りの規則](./contracts/input-files.md) | SC-007 |
| 操作 | FR-019 と FR-021 の表の全行 | SC-004 |
| 切り替え | 非対応のファイルを指定しても、元の再生と字幕が続く | FR-005 |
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

利用者本人が、30分の同じファイルで次の4通りを試す。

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
npm run build
npx cf deploy ./dist --dry-run
```

「Preparing an assets-only deployment」と出て、エラーなく終わること。実際の配信は
[contracts/deployment.md](./contracts/deployment.md) に従う。
