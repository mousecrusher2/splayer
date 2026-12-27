# splayer

端末にある動画や音声を、ブラウザだけで再生するプレーヤー。音量を -24 LUFS に揃え、YouTube に近い操作と、yt-dlp で
取得した heatmap、チャプター、字幕、サムネイル、ストーリーボードの表示を備える。サーバー側の処理はない。

- **仕様**: [spec.md](specs/001-local-media-player/spec.md)。動作はこれを正とする。
- **憲章**: [constitution.md](.specify/memory/constitution.md)。配信の方式を定める。
- **調査の記録**: [research.md](specs/001-local-media-player/research.md)。技術を選んだ理由と実測値。更新しない。

## 決まり

- 動作を変えるときは、先に `spec.md` を直し、同じ番号(`FR-015`、`US2-8` など)を名前に持つテストも合わせて直す。番号は
  振り直さず、消した番号も使い回さない。
- ブラウザの版ごとの対応表を持たない。再生できる形式は、実行時に `canPlayType` で尋ねる。ブラウザが再生に対応しない形式の
  扱いは決めない。
- ラウドネスの正しさは、ITU-R BS.1770 と EBU Tech 3341 だけを基準にする。近似を加えず、ffmpeg の値と比べない。
- ラウドネスの計算か係数を変えたら、`src/loudness/algorithm.ts` の版番号を増やす。
- 開いた後は通信しない。動的 `import` を使わず、Worker と WASM は本体に埋め込む。`public/_headers` の CSP を緩めない。
- 画面の文と部品の名前は `src/components/messages.ts` に置き、E2E テストもそこから読む。
- E2E テストは、ほかのテストの実行順に依存させない。保存状態が要るテストは、そのテストの中で作る。
- `oxc-transform-react` は実験的なので、版を1つに固定する。問題があれば、`vite.config.ts` の `compiler` を外せば使わずに済む。
- 個人のファイルと、再配布できない素材を Git に含めない。

## 準備

- Node.js(LTS の最新版、または最新版)と pnpm 12
- Rust(版は `rust-toolchain.toml` で固定)と `wasm-pack`
- Windows の Chrome、Edge
- ffmpeg(テスト用メディアの作成)
- Python 3.10 以上(係数を確かめるときだけ)

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install firefox
pnpm build:wasm
pnpm fixtures      # tests/fixtures/generated/ に素材を作る
```

### EBU の試験音声

`pnpm test` は、EBU Tech 3341 のケース 7 と 8 の音声を `tests/fixtures/ebu/` から読む。再配布できないため Git に
含めない。[EBU の Loudness test set](https://tech.ebu.ch/publications/ebu_loudness_test_set) は自動の取得を拒否するので、
インターネットアーカイブにある同じ v05 の zip から、必要な2つを取り出す。

```powershell
$zip = "$env:TEMP\ebu-loudness-test-setv05.zip"
curl.exe --fail -o $zip "https://web.archive.org/web/20170331172519id_/https://tech.ebu.ch/docs/testmaterial/ebu-loudness-test-setv05.zip"
New-Item -ItemType Directory -Force tests/fixtures/ebu
tar.exe -xf $zip -C tests/fixtures/ebu "seq-3341-7_seq-3342-5-24bit.wav" "seq-3341-2011-8_seq-3342-6-24bit-v02.wav"
```

## 開発とテスト

```sh
pnpm dev           # 開発中の画面
pnpm check         # 型検査、oxlint、oxfmt、clippy、rustfmt
pnpm test          # Vitest と cargo test
pnpm build         # 配信物を dist/ に作る
pnpm test:e2e      # dist/ を、Chrome、Edge、Firefox と、WebCodecs を無効にした Firefox で確かめる
python crates/loudness/k-weighting/design.py --check   # 係数を求め直し、表と一致するか確かめる
```

- E2E は `dist/` を使うので、先に `pnpm build` を実行する。`pnpm test:e2e --project=chrome` のように、ブラウザを選べる
  (`chrome`、`edge`、`firefox`、`firefox-no-webcodecs`)。
- Firefox では11件がスキップされる。2件は、Playwright の Firefox が本物のタッチに対応しないためである。残りは、素の
  `<video>` でも音声が鳴らない形式の確認で、実行中に判断する。
- `watch.spec.ts` には失敗を期待するテストがあり、実行中の一覧には失敗の印で出るが、合格に数える。
- 負荷が高いと、ヘッドレスの Firefox が全画面で描画を止め、操作部が消えるのを待つテストがまれに失敗する。そのときは
  環境変数 `SPLAYER_E2E_WORKERS` で並列数を下げる(既定は 6)。

## 手動の確認

自動テストでは確かめられないことを、Windows の実機で確かめる。Playwright の Firefox は通常版と異なるため、通常版の
Firefox でも再生と補正を確かめる。

**Chrome と Edge での操作**

- メディアキーで再生と一時停止を切り替える。停止キーはその位置で一時停止し、もう一度押しても再生しない。
- 別のタブを前面にして1分ほど再生し、停止キーを押す。元のタブに戻ったとき、止めた位置のままになっている。
- タッチ画面で長押ししている間だけ2倍速になり、左右のダブルタップで設定した秒数だけ移動する。
- 全画面で速度や字幕のメニュー、キー操作の一覧を開き、`Esc` を2回押す。1回目は全画面だけが終わり、2回目で開いていた
  ものが閉じる。自動テストの `Esc` は、Chrome と Edge 自身の処理を通らない。
- 開いた直後にクリックせずドロップする。自動再生を拒否されたら、ボタン1回で予定の位置と音量で始まる。

**yt-dlp で取得したデータ**

```powershell
$videoUrl = Read-Host "検証用動画の URL"
yt-dlp --write-info-json --write-thumbnail --write-subs --write-auto-subs --sub-langs "ja,en" $videoUrl
yt-dlp -f sb0 $videoUrl
```

2つ目のコマンドで `.info.json` を書き直さない。書き直すと、`fps` がストーリーボードの画像の間隔に変わる。

取得したファイルをまとめてドロップし、補正された音量で始まること、heatmap、チャプター、字幕、シークバーの画像が出ること、
タイトルや説明文が出ないことを確かめる。

**待ち時間(SC-002、SC-010)**: 音声が Opus の30分のファイルを、Chrome と Edge で、初めて開く場合と開き直す場合に試す。
4通りとも、待ち時間が気にならなければよい。

## ブラウザの制約で使えない操作

FR-034 と SC-004 の例外を、ここに理由とともに書く。

| 操作               | 環境                    | 理由                                                                                 |
| ------------------ | ----------------------- | ------------------------------------------------------------------------------------ |
| メディアキー       | Windows の Chrome、Edge | 数秒しかない音声、音声のない動画、ミュート中は、ブラウザがメディアキーを割り当てない |
| メディアキー       | Android の Firefox      | 対応する操作画面がない                                                               |
| 独自の操作部と字幕 | iPhone の全画面         | 映像だけの全画面しか使えず、Safari の操作部になる                                    |

メディアキーの条件は、Chrome 159 と Edge 159 で実測した。20秒の動画、12秒の音声だけのファイル、8秒の無音の音声が入った
動画では使えた。3秒の動画、8秒の音声のない動画、ミュート中の20秒の動画では使えなかった。

## 配信

Cloudflare CLI(`cf`)で、`dist/` の静的ファイルだけを配信する。Wrangler は使わない。

```sh
pnpm cf:login
pnpm cf:check      # ビルドして試行する。「Preparing an assets-only deployment」と出ること
pnpm cf:deploy     # ビルドして配信する
```
