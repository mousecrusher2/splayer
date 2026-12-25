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
  復号する。ほかの復号の手段は用意しない。
  - **WebCodecs がない環境**: 解析をせず、補正されないことを伝えて、待たずに元の音量で再生する。Mediabunny が
    自力で読める PCM も、環境ごとの動作を揃えるため解析しない。
  - **WebCodecs が対応しない形式**: 「解析できない形式」とし、形式を示して元の音量で再生する。
- **対象になる環境**: Android の Firefox には `AudioDecoder` がない(MDN の互換性データ)。補正ができないことは
  利用者の判断により許容する。テスト対象の Chrome、Edge、Firefox には影響しない。
- **順序**: 先頭から末尾まで、1つの復号器で順に処理する。区間に分けて並列に復号しない(理由は R3)。
- **メモリ**: ファイル全体をメモリに載せない。30分を超えるファイルでも、使用量は長さに比例しない。
- **実測(30分、48 kHz、ステレオ、WASM でのラウドネスの計算を含む)**:

  | ブラウザ | AAC(368 MB の MP4) | Opus(WebM) |
  |----------|----------------------|--------------|
  | Chrome | 2.7 秒 | 4.3 秒 |
  | Firefox | 11.4 秒 | 11.9 秒 |

  Edge は、計算を JavaScript で行った試作で 2.7 秒と 4.5 秒だった(Chrome の同じ試作は 2.6 秒と 4.4 秒)。
- **Alternatives considered**:
  - WASM の復号器(libopus、Symphonia): 試作では動いたが、利用者の判断により採らない。
  - `decodeAudioData`: ファイル全体を渡すと30分で約 690 MB の音声データになる。区切って渡すと、区切りごとに
    復号器が初期状態に戻り、近似になる。
  - 要素を早送り再生して録る: 時間がかかり、速度変更の処理で音が変わる。
  - 4分割の並列復号: Chrome で約1.4秒、Firefox で約4.6秒に縮むが、近似になるため採らない(R3)。

### 音声形式の対応(実測)

「再生」は `<video>` での再生、「解析」は `AudioDecoder` での復号を指す。

| 形式 | Chrome | Edge | Firefox |
|------|--------|------|---------|
| AAC(MP4、MKV、5.1ch) | 再生・解析 | 再生・解析 | 再生・解析 |
| Opus(WebM、MP4)、Vorbis、MP3、FLAC、WAV | 再生・解析 | 再生・解析 | 再生・解析 |
| AC-3、E-AC-3(MP4) | 再生不可 | 再生・解析 | 再生不可 |
| ALAC(M4A) | 再生不可 | 再生不可 | 再生不可 |

試した範囲では、再生できて解析できない形式はなかった。HE-AAC(2ch)は、3ブラウザとも復号できた。xHE-AAC と、
1ch の音声から 2ch を作る HE-AAC v2 は試していない。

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

  | ケース | 期待値 | 48 kHz | 7.35〜192 kHz の範囲 |
  |--------|--------|--------|----------------------|
  | 1 | -23.0 | -22.9933 | -22.9933〜-22.9919 |
  | 2 | -33.0 | -32.9933 | -32.9933〜-32.9919 |
  | 3 | -23.0 | -23.0139 | -23.0139〜-23.0124 |
  | 4 | -23.0 | -23.0139 | -23.0139〜-23.0124 |
  | 5 | -23.0 | -22.9787 | -22.9787〜-22.9772 |
  | 6(5.0ch) | -23.0 | -23.0163 | -23.0163〜-23.0148 |

- **WASM の実装の正確さ(実測)**: 試作の WASM は、規格を直訳した検証用の実装と 0.000000000001 LU 未満の
  差で一致した。渡すデータの長さを変えても、結果は完全に同じだった。SIMD で2チャンネルを同時に処理するが、
  チャンネルごとの計算の順序は変わらないため、近似にはならない。
- **速さへの影響**: 所要時間は JavaScript の試作とほぼ同じだった。時間の大半は復号が占めるためである。WASM の
  利点は、所要時間がブラウザの JavaScript の最適化に左右されにくいことにある。
- **ビルド**: `wasm-pack` で作り、試作では 29 KB、約7秒だった。
- **フィルターの係数**: サンプリング周波数ごとに決めた表を使う(下の「サンプリング周波数」)。
- **多チャンネル**: BS.1770 のチャンネルの重みを使い、LFE は除く。SC-001 は、端末がステレオなどへ変換する
  前の音で評価する。変換の方法は端末ごとに異なり、splayer からは決められない。
- **Alternatives considered**: 分割による並列処理(上記のとおり近似になる)。ヒストグラムによる集計
  (30分でもブロックは約 18,000 個で、すべて残しても負担にならない)。TypeScript での実装(WASM を使う指示による)。既存の
  `ebur128` クレート(計算の細部を規格と照合しにくく、独自の実装は小さく済む)。
  AudioWorklet での実時間計測(再生前に終わらない)。

### サンプリング周波数

- **Decision**: 復号した音声を、そのサンプリング周波数のまま計算する。リサンプリングしない。係数は周波数ごとに
  事前に求めた表([coefficients.json](./contracts/k-weighting/coefficients.json))から選ぶ。
- **使う周波数の値**: ファイルのメタデータではなく、復号した音声(`AudioData`)の `sampleRate` を使う。
  HE-AAC には、メタデータが 22.05 kHz でも復号後は 44.1 kHz になるファイルがある(3ブラウザで実測)。
  メタデータに従うと、フィルターもブロックの長さも誤る。Opus は、元の周波数によらず 48 kHz で復号される。
- **48 kHz**: 規格の表の値をそのまま使う。
- **ほかの周波数**: 規格は 48 kHz の係数だけを定め、ほかの周波数では同じ周波数特性になる係数を選ぶよう求めている。
  そこで、48 kHz の係数から閉じた式で求める。反復による最適化は使わない。段の数は、どの周波数でも規格と同じ
  2段とする。
  1. 高域通過の段は、48 kHz の係数から双一次変換を逆にたどって遮断周波数と Q を求め、目的の周波数で変換し直す。
  2. 高域を持ち上げる段は、振幅の2乗が `cos(w)` の2次式どうしの比になることを使う。決めた5つの周波数で規格の
     特性と一致する条件を連立一次方程式として解き、平方根だけで係数に戻す。
  3. 5つの周波数は、`atan(f / 1682 Hz)` の上のチェビシェフ点とする。1682 Hz は 48 kHz の係数から求まる値である。

  | 周波数 | 規格の特性との最大差 | 広く使われる計算式での最大差 |
  |--------|----------------------|------------------------------|
  | 7.35、8 kHz | 0.024、0.018 dB | 0.58、0.50 dB |
  | 11.025、12 kHz | 0.006、0.005 dB | 0.29、0.25 dB |
  | 16 kHz | 0.002 dB | 0.15 dB |
  | 22.05、24 kHz | 0.0005 dB | 0.07〜0.08 dB |
  | 32 kHz | 0.00006 dB | 0.03 dB |
  | 44.1 kHz | 0.000007 dB | 0.005 dB |
  | 64〜384 kHz | 0.00004 dB | 0.01〜0.05 dB |

  範囲は、20 Hz から、24 kHz とナイキスト周波数の低いほうまでである。
- **広く使われる計算式を採らない理由**: 両方の段を双一次変換だけで求める式は、48 kHz から離れるほど高域の
  特性と全体の利得がずれる。上の表のとおり、8 kHz では 0.5 dB になる。
- **低い周波数で差が残る理由**: 規格の特性はナイキスト周波数の近くでも傾いているが、デジタルフィルターの特性は
  そこで必ず平らになる。差は帯域の上端に集中する。4段に増やしても 7.35 kHz で 0.0075 dB までしか縮まらず、
  許容差の ±0.1 LU に対して十分小さいので、2段に揃える。
- **信号での確認(実測)**: 音量が変動しゲートが働く信号を各周波数で作り、192 kHz まで 48 kHz の結果と比べた。
  差は、22.05 kHz 以上で 0.0001 LU 未満、16 kHz 以下で 0.0008 LU 未満だった。
- **24 kHz を超える成分**: 規格は 48 kHz の係数しか定めていないため、基準がない。高域の特性をそのまま延長し、
  約 +4.04 dB の一定の利得で計算に含める。
- **表にない周波数**: 37.8 kHz や 50 kHz の FLAC は、3ブラウザとも復号できる。しかし、係数を用意しないため
  補正しない(利用者の判断)。「解析できない形式」とし、周波数も示して、元の音量で再生する。AAC、MP3、Opus が
  使う周波数はすべて表にあるので、対象は特殊な FLAC、WAV、Vorbis に限られる。必要になれば、表に加えるだけで対応できる。
- **係数の再現性**: `contracts/k-weighting/design.py` は、Python の標準ライブラリの `decimal` だけで計算し、最後に
  倍精度へ丸める。numpy や scipy は、版や環境によって結果が変わりうるため使わない。`python design.py --check` は、
  求め直した結果が `coefficients.json` と完全に一致するかを調べる。Windows の Python 3.11〜3.15 と Linux の
  Python 3.14 で一致した。係数は、`decimal` の別の実装でも、計算の桁数を 40〜120 桁に変えても、ビット単位で
  同じだった。アプリのビルドには含めない。
- **Alternatives considered**: 48 kHz へのリサンプリング(変換フィルターの誤差が加わり、処理も増える)。
  `AudioContext` による変換(ブラウザごとに変換の品質が異なる)。実行時の係数の計算(表で足りる)。
  数値最適化(低い周波数の差は縮まるが、結果が環境に依存し、導き方を確かめられない)。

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
  - ラウドネスの計算は Rust で書き、`wasm-pack` で WASM にする。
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
  キャプチャ段階で先に受け取って伝播を止めると、値は変わらず、splayer のコマンドだけが動いた。設定画面の中だけは
  先に受け取らず、部品とブラウザに任せる(利用者の判断)。
- **状態の管理**: 専用のライブラリは使わず、React の `useSyncExternalStore` で小さなストアを読む。
  再生位置のように細かく変わる表示は、React を通さず直接更新する。
- **型検査(実測)**: shadcn のひな型は TypeScript 6 を使うが、生成された部品は TypeScript 7.1 でも型検査を
  通った。ひな型の ESLint と Prettier は使わない。
- **Alternatives considered**: 部品の土台を Radix にする(現在の shadcn の既定は Base UI)。Media Chrome などの
  既製の操作部(長押し、heatmap、キー操作が仕様と異なり、上書きが多くなる)。
- **ライセンス**: Mediabunny は MPL-2.0 である。改変せずに使い、ライセンス表記を配信物に含める。

## 出典

- [cf: Projects](https://developers.cloudflare.com/cf/projects/)
- [cf: Programmatic configuration](https://developers.cloudflare.com/cf/projects/cloudflare-config/)
- [Workers static assets: Headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- [shadcn/ui: Vite](https://ui.shadcn.com/docs/installation/vite)
- [oxc-transform-react](https://www.npmjs.com/package/oxc-transform-react)
- [Oxc: React Compiler Support](https://oxc.rs/blog/2026-08-18-react-compiler-support)
- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/tree/main/packages/plugin-react)
- [Base UI: CSP Provider](https://base-ui.com/react/utils/csp-provider)
- [FFmpeg: f_ebur128.c](https://github.com/FFmpeg/FFmpeg/blob/master/libavfilter/f_ebur128.c)
- [Chromium: ffmpeg_demuxer.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/media/filters/ffmpeg_demuxer.cc)
- [Firefox: WebMDemuxer.cpp](https://github.com/mozilla-firefox/firefox/blob/main/dom/media/webm/WebMDemuxer.cpp)
- [Firefox: MediaFormatReader.cpp](https://github.com/mozilla-firefox/firefox/blob/main/dom/media/MediaFormatReader.cpp)
- [MDN browser-compat-data](https://github.com/mdn/browser-compat-data)
- [yt-dlp: mhtml.py](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/downloader/mhtml.py)
- [yt-dlp: YouTube extractor](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/youtube/_video.py)
