# Research: ローカルメディアプレーヤー

**Date**: 2026-12-25 | **Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)

「実測」と書いた項目は、2026-12-25 に Windows 11(24 論理コア)で、Chrome 159、Edge 159、
Playwright 版 Firefox 162 を使って確かめた。コーデックの対応は、通常版 Firefox でも同じ結果だった。
素材は ffmpeg で合成したもので、実際の動画での確認は実装時の E2E と手動確認で行う。

## R1. 配信と Cloudflare CLI

- **Decision**: Vite の出力 `dist/` を、`cf deploy ./dist` でアセット専用の Worker として配信する。
  `cloudflare.config.ts` には `name` と `compatibilityDate` だけを書き、`entrypoint` は書かない。
  `cf` 1.4 系を devDependency として固定する。
- **Rationale**: 公式文書が、ディレクトリを渡すとビルドを行わずアセット専用の Worker として配信すると
  定めている。`cf deploy ./dist --dry-run` を Wrangler のない環境で実行し、「assets-only deployment」と
  なることを実測した。憲章の原則 I〜III をそのまま満たす。
- **注意点**:
  - `package.json` に `"type": "module"` が必要。ないと `cloudflare.config.ts` の読み込みに失敗する(実測)。
  - `cloudflare.config.ts` がない状態で `cf deploy` を実行すると、CI では確認なしに自動構成が走る。
    設定ファイルを必ずコミットする。
  - `.cloudflare/` に出力が作られるため、`.gitignore` に加える。
- **Alternatives considered**: Wrangler(原則 III に反する)。`@cloudflare/vite-plugin`(静的ファイルを
  渡すだけなので不要)。

## R2. 音声の復号

- **Decision**: Mediabunny でファイルを少しずつ読んで音声だけを取り出し、WebCodecs の `AudioDecoder` で
  復号する。`AudioDecoder` がない、または形式に対応しないときは、30秒ごとに小さなファイルへ詰め直して
  `decodeAudioData` に渡す。どちらでも復号できなければ「解析できない形式」とする。
- **Rationale**: どちらの経路も、ファイル全体をメモリに載せない。30分を超えるファイルでも、メモリの
  使用量は長さに比例しない。
- **実測(30分、48 kHz、ステレオ、4分割で並列に復号し、ラウドネスの計算を含む)**:

  | ブラウザ | AAC(368 MB の MP4) | Opus(WebM) |
  |----------|----------------------|--------------|
  | Chrome | 1.4 秒 | 1.4 秒 |
  | Edge | 1.4 秒 | 1.4 秒 |
  | Firefox | 4.7 秒 | 4.5 秒 |

  代替経路は、WebCodecs を無効にした Firefox で、5分ぶんが約1.5秒、展開後の音声は最大 12 MB だった。
- **代替経路が必要な理由**: Android の Firefox に `AudioDecoder` がない(MDN の互換性データ)。
  代替経路がないと、対応ブラウザで補正が一切できず、仕様の「致命的な欠落」に当たる。
- **Alternatives considered**:
  - ファイル全体を `decodeAudioData` に渡す: 30分で約 690 MB の音声データになり、動画全体の読み込みも
    必要になる。
  - 要素を早送り再生して録る: 時間がかかり、速度変更の処理で音が変わる。
  - ffmpeg.wasm: 配信サイズが大きく、ブラウザの復号より遅い。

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

- **Decision**: ITU-R BS.1770 の統合ラウドネスを TypeScript で実装する。100 ms ごとのエネルギーだけを
  保持し、最後に 400 ms ブロック(75% 重複)へまとめて、-70 LUFS の絶対ゲートと -10 LU の相対ゲートを
  適用する。計算は Worker で行う。
- **Rationale**: 復号に比べて計算は軽く、WASM は不要である。100 ms ごとの値は区間ごとに独立して
  求められるため、4分割で並列に処理できる。分割の境界では 0.5 秒手前から復号し、フィルターを
  落ち着かせる。
- **精度(実測)**: 30分の素材で -23.11 LUFS となり、ffmpeg の `ebur128` の -23.1 LUFS と一致した。
  分割しない場合と4分割の結果は同じだった。代替経路との差は 0.006 LU 以下だった。
- **多チャンネル**: BS.1770 のチャンネルの重みを使う。SC-001 は、端末がステレオなどへ変換する前の音で
  評価する。変換の方法は端末ごとに異なり、splayer からは決められない。
- **Alternatives considered**: `ebur128` 系の WASM(配信物とビルドが増えるが、速度の利点がない)。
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

- **全画面**: プレーヤー全体を `requestFullscreen` で表示する。iPhone では使えないため、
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

## R12. 開いた後のオフライン動作

- **Decision**: 遅延読み込み(動的 `import`)を使わず、Worker は本体に埋め込んで Blob から起動する。
  Service Worker は使わない。
- **Rationale**: 解析の中止は Worker の終了で行うため、中止のたびに新しい Worker を起動する。別ファイルに
  すると、切断後の起動が失敗し SC-005 に反する。オフラインから開くことは対象外なので、Service Worker は
  不要である。
- **CSP**: `public/_headers` で外部との通信を禁止し、`worker-src blob:` と `media-src blob:` だけを
  許可する。ファイルが端末の外に出ないこと(FR-004)を、ブラウザにも強制させる。

## R13. 言語とツール

- **Decision**: TypeScript 7、Vite 8、Preact 11 と `@preact/signals`、Mediabunny 1.66 系を使う。
  テストは Vitest 5 と Playwright 1.66、整形と静的検査は Biome 2 を使う。
- **Rationale**: 操作部、設定、一覧、通知の状態が互いに関係するため、宣言的な UI が向く。Preact は
  小さく、`tsc` だけで型検査でき、専用のコンパイラーが要らない。
- **Alternatives considered**: フレームワークなし(状態の同期を手で書くことになる)。Svelte(TypeScript 7 と
  専用の型検査ツールの組み合わせを別途確かめる必要がある)。Media Chrome などの既製の操作部(長押し、
  heatmap、キー操作が仕様と異なり、上書きが多くなる)。
- **ライセンス**: Mediabunny は MPL-2.0 である。改変せずに使い、ライセンス表記を配信物に含める。

## 出典

- [cf: Projects](https://developers.cloudflare.com/cf/projects/)
- [cf: Programmatic configuration](https://developers.cloudflare.com/cf/projects/cloudflare-config/)
- [Workers static assets: Headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- [Chromium: ffmpeg_demuxer.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/media/filters/ffmpeg_demuxer.cc)
- [Firefox: WebMDemuxer.cpp](https://github.com/mozilla-firefox/firefox/blob/main/dom/media/webm/WebMDemuxer.cpp)
- [Firefox: MediaFormatReader.cpp](https://github.com/mozilla-firefox/firefox/blob/main/dom/media/MediaFormatReader.cpp)
- [MDN browser-compat-data](https://github.com/mdn/browser-compat-data)
- [yt-dlp: mhtml.py](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/downloader/mhtml.py)
- [yt-dlp: YouTube extractor](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/youtube/_video.py)
