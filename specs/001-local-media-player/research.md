# Research: ローカルメディアプレーヤー

**Date**: 2026-12-25 | **Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)

「実測」と書いた項目は、2026-12-25 に Windows 11(24 論理コア)で、Chrome 159、Edge 159、
Playwright 版 Firefox 162 を使って確かめた。コーデックの対応は、通常版 Firefox でも同じ結果だった。
素材は合成したもので、実際の動画での確認は実装時の E2E と手動確認で行う。ffmpeg は素材の作成にだけ使い、
ラウドネスの正しさの基準にはしない(R3)。

## R1. 配信と Cloudflare CLI

- **Decision**: Vite の出力 `dist/` を、`cf deploy ./dist` でアセット専用の Worker として配信する。
  `cloudflare.config.ts` には `name` と `compatibilityDate` だけを書き、`entrypoint` は書かない。
  `cf` 1.4 系を devDependency として固定し、pnpm で導入する。
- **Rationale**: 公式文書が、ディレクトリを渡すとビルドを行わずアセット専用の Worker として配信すると
  定めている。`cf deploy ./dist --dry-run` を Wrangler のない環境で実行し、「assets-only deployment」と
  なることを実測した。憲章の原則 I〜III をそのまま満たす。
- **注意点**:
  - `package.json` に `"type": "module"` が必要。ないと `cloudflare.config.ts` の読み込みに失敗する(実測)。
  - `cloudflare.config.ts` がない状態で `cf deploy` を実行すると、CI では確認なしに自動構成が走る。
    設定ファイルを必ずコミットする。
  - `.cloudflare/` に出力が作られるため、`.gitignore` に加える。
  - pnpm 12 は、`cf` が依存する `workerd` のビルドスクリプトを許可も拒否もしないと、導入をエラーにする。
    `pnpm-workspace.yaml` の `allowBuilds` で `workerd: false` とする。この設定で導入でき、ビルドスクリプトを
    動かさなくても配信の試行は成功した(実測)。
- **Alternatives considered**: Wrangler(原則 III に反する)。`@cloudflare/vite-plugin`(静的ファイルを
  渡すだけなので不要)。

## R2. 音声の復号

- **Decision**: Mediabunny でファイルを少しずつ読んで音声だけを取り出し、WebCodecs の `AudioDecoder` で
  復号する。`AudioDecoder` がない、または形式に対応しないときは、WASM の復号器を使う。どちらでも復号
  できなければ「解析できない形式」とする。
- **順序**: 先頭から末尾まで、1つの復号器で順に処理する。区間に分けて並列に復号しない(理由は R3)。
- **メモリ**: どちらの経路も、ファイル全体をメモリに載せない。30分を超えるファイルでも、使用量は長さに
  比例しない。
- **WASM の復号器**: Mediabunny の独自の復号器として登録するため、以降の処理は WebCodecs と共通になる。

  | 形式 | 復号器 | 試作 |
  |------|--------|------|
  | Opus | libopus(npm の `opus-decoder`) | 確認済み |
  | AAC-LC(2ch まで) | Symphonia(Rust) | 確認済み |
  | MP3、Vorbis、FLAC | Symphonia(Rust) | 未確認。実装時に確かめる |
  | HE-AAC、3ch 以上の AAC、AC-3 | なし。「解析できない形式」とする | - |

- **実測(30分、48 kHz、ステレオ、WASM でのラウドネスの計算を含む)**:

  | ブラウザと復号の方法 | AAC(368 MB の MP4) | Opus(WebM) |
  |----------------------|----------------------|--------------|
  | Chrome、WebCodecs | 2.7 秒 | 4.3 秒 |
  | Chrome、WASM | 3.9 秒 | 6.3 秒 |
  | Firefox、WebCodecs | 11.4 秒 | 11.9 秒 |
  | Firefox、WASM | 7.1 秒 | 8.4 秒 |

  Edge は、計算を JavaScript で行った試作で 2.7 秒と 4.5 秒だった(Chrome の同じ試作は 2.6 秒と 4.4 秒)。
  WebCodecs を無効にした Firefox でも WASM の経路が動き、2分ぶんの結果は WebCodecs の経路と AAC で
  0.0000001 LU、Opus で 0.00005 LU の差だった。
- **WebCodecs を優先する理由**: 対応する形式が広く、ファーストクラスの Chrome では WASM より速い。
  Firefox では WASM のほうが速いため、待ち時間が気になる場合は、Firefox でだけ WASM を優先する余地がある。
- **WASM の復号器が必要な理由**: Android の Firefox に `AudioDecoder` がない(MDN の互換性データ)。
  これがないと、対応ブラウザで補正が一切できず、仕様の「致命的な欠落」に当たる。
- **Alternatives considered**:
  - ファイル全体を `decodeAudioData` に渡す: 30分で約 690 MB の音声データになり、動画全体の読み込みも
    必要になる。
  - 30秒ごとに区切って `decodeAudioData` に渡す: 区切りごとに復号器が初期状態に戻り、近似になる。
  - Rust の `opus-decoder` クレート: 16 bit の整数を経由し、値が丸まる。
  - 要素を早送り再生して録る: 時間がかかり、速度変更の処理で音が変わる。
  - ffmpeg.wasm: 配信サイズが大きい。
  - 4分割の並列復号: Chrome で約1.4秒、Firefox で約4.6秒に縮むが、近似になるため採らない(R3)。

### 音声形式の対応(実測)

「再生」は `<video>` での再生、「解析」は `AudioDecoder` での復号を指す。

| 形式 | Chrome | Edge | Firefox |
|------|--------|------|---------|
| AAC(MP4、MKV、5.1ch) | 再生・解析 | 再生・解析 | 再生・解析 |
| Opus(WebM、MP4)、Vorbis、MP3、FLAC、WAV | 再生・解析 | 再生・解析 | 再生・解析 |
| AC-3、E-AC-3(MP4) | 再生不可 | 再生・解析 | 再生不可 |
| ALAC(M4A) | 再生不可 | 再生不可 | 再生不可 |

試した範囲では、再生できて解析できない形式はなかった。HE-AAC と xHE-AAC は試していない。

## R3. ラウドネスの計算

- **Decision**: ITU-R BS.1770 の統合ラウドネスを、近似を加えずに Rust で実装し、WASM にして Worker で動かす。
  次のとおりに計算する。
  1. K 特性フィルターを、先頭から末尾まで状態を保ったまま、倍精度で1回だけ通す。
  2. フィルターの出力から、400 ms ブロック(75% 重複)ごとの平均二乗を求める。
  3. 全ブロックの値を残し、最後に -70 LUFS の絶対ゲートと、平均より 10 LU 低い相対ゲートを適用する。
- **区間ごとに独立して計算しない**: K 特性フィルターは再帰型(IIR)で、出力はそれまでの全サンプルに
  依存する。相対ゲートも全体の平均が決まるまで定まらない。100 ms ごとにフィルターを初期化して計算すると、
  45 Hz の正弦波で 0.27 LU ずれた(実測)。手前から復号して状態を近づける方法も、復号器とフィルターの
  両方で近似になる。30分の Opus では、4分割の結果が連続処理と 0.000007 LU だけ異なった。差は小さいが、
  規格どおりに計算できるので採らない。
- **正しさの基準**: 規格と、規格の適合試験だけを基準にする。ffmpeg の `ebur128` は基準にしない。ブロックの
  ラウドネスを 0.01 LU 刻みのヒストグラムに切り捨てて集計するためである(`f_ebur128.c` の `HIST_GRAIN`)。
  同じ音声で、近似のない計算と 0.002〜0.005 LU の差が出た。
- **適合の確認(実測)**: EBU Tech 3341 の試験信号のうち、合成できる 1〜6 を近似なしで計算した。
  許容差はすべて ±0.1 LU である。

  | ケース | 期待値 | 48 kHz | 44.1 kHz |
  |--------|--------|--------|----------|
  | 1 | -23.0 | -22.993 | -22.991 |
  | 2 | -33.0 | -32.993 | -32.991 |
  | 3 | -23.0 | -23.014 | -23.011 |
  | 4 | -23.0 | -23.014 | -23.011 |
  | 5 | -23.0 | -22.979 | -22.976 |
  | 6(5.0ch) | -23.0 | -23.016 | -23.0135 |

- **WASM の実装の正確さ(実測)**: 試作の WASM は、規格を直訳した検証用の実装と 0.000000000001 LU 未満の
  差で一致した。渡すデータの長さを変えても、結果は完全に同じだった。SIMD で2チャンネルを同時に処理するが、
  チャンネルごとの計算の順序は変わらないため、近似にはならない。
- **速さへの影響**: 所要時間は JavaScript の試作とほぼ同じだった。時間の大半は復号が占めるためである。WASM の
  利点は、復号器を同じ仕組みで組み込めることと、結果がブラウザの最適化に左右されないことにある。
- **ビルド**: `wasm-pack` で作り、試作では 154 KB(AAC の復号器を含む)、約12秒だった。
- **フィルターの係数**: 48 kHz では規格の表の値をそのまま使う。規格は、ほかのサンプリング周波数では同じ
  周波数特性になる係数を選ぶよう求めているため、元のアナログ特性から計算する。規格の特性との差は、
  20 Hz〜20 kHz で、44.1 kHz のとき最大 0.005 dB、96 kHz のとき最大 0.028 dB だった。
- **多チャンネル**: BS.1770 のチャンネルの重みを使い、LFE は除く。SC-001 は、端末がステレオなどへ変換する
  前の音で評価する。変換の方法は端末ごとに異なり、splayer からは決められない。
- **Alternatives considered**: 分割による並列処理(上記のとおり近似になる)。ヒストグラムによる集計
  (30分でもブロックは約 18,000 個で、すべて残しても負担にならない)。TypeScript での実装(WASM を使う指示による)。既存の
  `ebur128` クレート(計算の細部を規格と照合しにくく、独自の実装は小さく済む)。
  AudioWorklet での実時間計測(再生前に終わらない)。

## R4. 補正の適用

- **Decision**: 補正量は `min(0, -24 - L)` dB とし、`video.volume` に「利用者の音量 × 補正の倍率」を
  設定する。`volume` を変更できない環境(iPhone と iPad)でだけ、Web Audio の `GainNode` を使う。
- **Rationale**: 補正は音量を下げるだけなので、0〜1 の `volume` で表せる。3ブラウザすべてで
  `volume = 0.25` のとき振幅が 0.250 倍になった(実測)。要素だけで完結し、シークや速度の変更の影響も
  受けない。
- **判定**: ブラウザ名では判定せず、`volume` に 0.5 を設定して読み戻した値で判定する。
- **Alternatives considered**: 常に Web Audio を使う(自動再生の制限が増え、遅延と障害の要因も増える)。

## R5. ブラウザが選ぶ音声トラックの特定

- **Decision**: Safari では `video.audioTracks` で有効なものを使う。それ以外では、次の規則で求める。

  | エンジン | 規則 |
  |----------|------|
  | Chromium、MP4/MOV | 有効フラグの付いた最初の対応トラック。有効な音声がどれも非対応なら、無効な中で最初の対応トラック。全トラックが無効ならフラグを無視する。映像だけが有効なら音声なし |
  | Chromium、その他 | ファイル内で最初の対応トラック |
  | Firefox | ファイル内で最初の対応トラック(フラグは無視) |

- **Rationale**: `audioTracks` は Chrome と Firefox で既定では使えない。異なる音程の2音声を入れた
  ファイルで、実際に鳴る音声を実測した。MP4 で2番目だけが有効な場合、Chrome と Edge は2番目、
  Firefox は1番目を再生した。WebM では、3ブラウザとも既定フラグに関係なく1番目を再生した。
  Chromium の `ffmpeg_demuxer.cc` と、Firefox の `WebMDemuxer.cpp`、`MediaFormatReader.cpp` の
  内容とも一致する。
- **既知の限界**: 有効な AC-3 と無効な AAC が入った MP4 は、Chrome 159 では音が出なかった。Chromium の
  最新のソースには、AAC を選ぶ処理がある。どちらでも、解析対象を AAC とすることに害はない。
- **維持の方法**: ブラウザの更新で規則が変わりうるため、この実験を E2E テストとして残す。

## R6. 動画の切り替えと再生可否の判定

- **Decision**: 新しいメディアは、別の `<video>` 要素で先に読み込む。`loadeddata` が発生したら切り替え、
  `error` なら破棄する。メディア、動画データ、要素を1つの「セッション」にまとめ、丸ごと入れ替える。
  iOS では再生前に `loadeddata` が発生しないことがあるため、`loadedmetadata` の後に一定時間待って
  受け入れる。
- **Rationale**: FR-005 は、新しいファイルが非対応のとき元の再生を途切れさせないことを求める。
  セッション単位の入れ替えは、FR-028(以前のデータを使わない)も構造的に満たす。
- **Alternatives considered**: 1つの要素の `src` を差し替える(失敗時に元の再生が途切れる)。
  `canPlayType` だけで判定する(ファイルの中身までは分からない)。

## R7. ファイルの同一性と保存先

- **Decision**: 識別子は、名前、大きさ、更新日時、中身の一部の SHA-256 をつなげたものとする。中身の
  一部は、先頭、中央、末尾の各 64 KiB とする。解析結果と再生位置は IndexedDB、設定は `localStorage` に
  保存する。
- **Rationale**: 読むのは最大 192 KiB なので、ファイルの大きさによらず一瞬で終わる。設定は起動時に
  同期的に読めるほうが、画面のちらつきがない。
- **保存期間**: 永続化の要求(`navigator.storage.persist()`)は行わない。Firefox では許可を求める
  表示が出るためである。端末の空き容量が不足したときや、Safari で長期間使わなかったときは消える
  ことがあり、その場合は解析し直す。

## R8. yt-dlp のファイル

yt-dlp 2026.12.12 で取得した実ファイルと、yt-dlp のソースで確認した。読み取りの規則は
[contracts/input-files.md](./contracts/input-files.md) に定める。

- **`fps` は検証が必要**: ストーリーボードを選んで取得した `.info.json` では、最上位の `fps` が
  `0.2015…`(画像の間隔)になる。`vcodec` が `none` のときや 1 未満のときは使わない。
- **`srv1` と `srv2` は実体参照が二重**: `&amp;#39;` のように書かれているため、XML として読んだ後に
  もう一度復元する。
- **自動生成の字幕**: `srv2` は単語ごとの追記、`srv3` と `json3` は改行だけの追記を含む。追記を元の行に
  まとめると、`srt`、`srv1`、`srv2`、`srv3`、`ttml`、`json3` の6形式が同じ 52 件に揃った。`vtt` だけは
  前の行を重ねて繰り返す形で、103 件になる。
- **ストーリーボード**: `.mhtml` には、1枚の画像に並ぶ列数と行数が書かれていない。`.info.json` の
  `formats[]` にある `columns`、`rows`、`fps` を使う。`.info.json` がないときは、画像の URL に含まれる
  `L0`〜`L3` から推定し、推定できなければ画像を表示しない。
- **Decision**: 字幕とストーリーボードの読み取りは自前で実装する。XML には `DOMParser` を使う。
- **Alternatives considered**: ブラウザの `<track>` に任せる(`vtt` しか読めず、色や位置の指定も反映される)。

## R9. 字幕の表示

- **Decision**: 全形式を共通のキューに変換し、`TextTrack`(`hidden`)に登録する。表示は `cuechange` を
  受けて splayer が描く。iPhone の全画面でだけ `showing` に切り替え、ブラウザに描かせる。
- **Rationale**: 時刻の管理をブラウザに任せられ、通常の表示では操作部を避けた位置に同じ見た目で
  描ける。iPhone の全画面は映像だけを表示するため、独自の描画は見えない。

## R10. 全画面、メディアキー、フレーム送り

- **全画面**: `document.documentElement` を `requestFullscreen` で表示する。shadcn/ui のポップオーバー、
  ダイアログ、通知は `body` の直下に描かれるため、プレーヤーの要素だけを全画面にすると見えなくなる。
  ページ全体なら、3ブラウザとも見えることを実測した。iPhone では使えないため、
  `webkitEnterFullscreen` を使い、Safari の操作部を許容する(FR-008)。
- **メディアキー**: Media Session API の `play`、`pause`、`stop` を登録し、`stop` は一時停止とする。
  Android の Firefox には対応する操作画面がない(MDN の互換性データ)。
- **フレーム送り**: フレームレートは、検証済みの `.info.json` の `fps`、Mediabunny で求めた値、1/30 秒の
  順に採用する。現在のフレームの時刻は `requestVideoFrameCallback` で得て、移動先はフレームの中央に
  する。境界を指定すると、丸め誤差で同じフレームに留まることがある。

## R11. 自動再生の拒否

- **Decision**: `play()` が `NotAllowedError` で拒否されたら、準備済みのセッションを保ったまま再生ボタンを
  表示する。押されたら `play()` だけを呼ぶ。
- **Rationale**: 位置と音量は `play()` の前に設定済みなので、再解析も再読み込みも要らない(FR-003)。

## R12. 開いた後のオフライン動作と CSP

- **Decision**: 遅延読み込み(動的 `import`)を使わず、Worker は本体に埋め込んで Blob から起動する。
  フォントは端末のものを使う。Service Worker は使わない。
- **Rationale**: 解析の中止は Worker の終了で行うため、中止のたびに新しい Worker を起動する。別ファイルに
  すると、切断後の起動が失敗し SC-005 に反する。埋め込んだ Worker は、3ブラウザとも切断後に起動できた
  (実測)。オフラインから開くことは対象外なので、Service Worker は不要である。
- **CSP**: `public/_headers` で外部との通信を禁止し、`worker-src blob:` と `media-src blob:` だけを
  許可する。ファイルが端末の外に出ないこと(FR-004)を、ブラウザにも強制させる。
- **WASM の読み込み**: `script-src` に `'wasm-unsafe-eval'` を加える。加えないと Chrome で拒否された(実測)。
  JavaScript の `eval` は許可されない。通信を禁止しているため `fetch` では読み込めず、WASM は base64 で Worker に
  埋め込む。
- **shadcn/ui との両立(実測)**: Base UI の `CSPProvider` に `disableStyleElements` を指定すると、
  `style-src 'self'` のまま、ポップオーバー、ダイアログ、スライダー、進み具合、通知が動いた。shadcn の
  Vite ひな型に付く `ThemeProvider` は `<style>` を挿入して違反になるため、使わない。

## R13. 言語、UI、ツール

- **Decision**:
  - 言語とビルドは TypeScript 7 と Vite 8、パッケージ管理は pnpm 12 とする。
  - UI は React 19、Tailwind CSS 4、shadcn/ui(Base UI 版)とする。Preact は使わない。
  - React の変換には `oxc-transform-react` 0.164 を使い、React Compiler を有効にする。
  - ラウドネスの計算と WASM の復号器は Rust で書き、`wasm-pack` でビルドする。
  - 音声の取り出しは Mediabunny 1.66 系とする。
  - テストは Vitest 5 と Playwright 1.66、整形と静的検査は Biome 2 とする。
- **React にする理由**: 利用者が shadcn の使用と Preact の禁止を指示した。shadcn/ui の公式の対象は React で
  ある。
- **`oxc-transform-react`**: React Compiler の Rust 版で、TypeScript、JSX、Fast Refresh の変換も一度に行う。
  `@vitejs/plugin-react` 6.4 の `react({ compiler: true })` から使う。
  - **実験的な機能**: 開発元が、出力を確認してから本番で使うよう注意している。バージョンを固定し、E2E テストは
    ビルド後の配信物に対して行う。`@vitejs/plugin-react` 6.4 が受け付けるのは 0.152 以上 0.165 未満である。
  - **実測**: 試作の画面で最適化が働き、3ブラウザとも有効にする前と同じ動作だった。shadcn/ui の生成部品には、
    最適化が見送られるものがあった(通知など)。動作には影響しない。
  - **書き方の制約**: 描画中に `<video>` の状態や ref を直接読まない。`useMemo` と `useCallback` は原則として
    書かず、コンパイラーに任せる。`logDiagnostics` を有効にし、自作の部品で最適化の見送りがないか確かめる。
- **shadcn/ui を使う範囲**: ボタン、ポップオーバー(速度、字幕、設定、チャプターの一覧)、ダイアログ
  (キー操作の一覧)、スライダー(音量)、進み具合、通知に使う。シークバーは、heatmap、チャプターの区切り、
  画像を重ねるため、Tailwind で自作する。
- **キー操作との両立(実測)**: shadcn/ui のスライダーなどは、矢印キーを自分で処理する。ウィンドウの
  キャプチャ段階で先に受け取って伝播を止めると、値は変わらず、splayer のコマンドだけが動いた。
- **状態の管理**: 専用のライブラリは使わず、React の `useSyncExternalStore` で小さなストアを読む。
  再生位置のように細かく変わる表示は、React を通さず直接更新する。
- **型検査(実測)**: shadcn のひな型は TypeScript 6 を使うが、生成された部品は TypeScript 7.1 でも型検査を
  通った。ひな型の ESLint と Prettier は使わない。
- **Alternatives considered**: 部品の土台を Radix にする(現在の shadcn の既定は Base UI)。Media Chrome などの
  既製の操作部(長押し、heatmap、キー操作が仕様と異なり、上書きが多くなる)。
- **ライセンス**: Mediabunny と Symphonia は MPL-2.0、`opus-decoder` は MIT である。改変せずに使い、
  ライセンス表記を配信物に含める。

## 出典

- [cf: Projects](https://developers.cloudflare.com/cf/projects/)
- [cf: Programmatic configuration](https://developers.cloudflare.com/cf/projects/cloudflare-config/)
- [Workers static assets: Headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- [shadcn/ui: Vite](https://ui.shadcn.com/docs/installation/vite)
- [oxc-transform-react](https://www.npmjs.com/package/oxc-transform-react)
- [Oxc: React Compiler Support](https://oxc.rs/blog/2026-08-18-react-compiler-support)
- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/tree/main/packages/plugin-react)
- [Symphonia](https://github.com/pdeljanov/Symphonia)
- [opus-decoder](https://www.npmjs.com/package/opus-decoder)
- [Base UI: CSP Provider](https://base-ui.com/react/utils/csp-provider)
- [FFmpeg: f_ebur128.c](https://github.com/FFmpeg/FFmpeg/blob/master/libavfilter/f_ebur128.c)
- [Chromium: ffmpeg_demuxer.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/media/filters/ffmpeg_demuxer.cc)
- [Firefox: WebMDemuxer.cpp](https://github.com/mozilla-firefox/firefox/blob/main/dom/media/webm/WebMDemuxer.cpp)
- [Firefox: MediaFormatReader.cpp](https://github.com/mozilla-firefox/firefox/blob/main/dom/media/MediaFormatReader.cpp)
- [MDN browser-compat-data](https://github.com/mdn/browser-compat-data)
- [yt-dlp: mhtml.py](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/downloader/mhtml.py)
- [yt-dlp: YouTube extractor](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/youtube/_video.py)
