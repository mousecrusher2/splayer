# Research: ローカルメディアプレーヤー

**Date**: 2026-12-26 | **Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)

「実測」と書いた項目は、2026-12-25 に Windows 11(24 論理コア)で、Chrome 159、Edge 159、
Playwright 版 Firefox 162 を使って確かめた。コーデックの対応は、通常版 Firefox でも同じ結果だった。
2026-12-26 に、R5 の選択規則、R10 の `Esc` と末尾の動作とフレーム送り、R14 の保存状態の引き継ぎを、Chrome 159.0.8154.113、
Edge 159.0.4402.78、Playwright 版 Firefox 162.0.1 で追加で確かめた。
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

- **Decision**: [Mediabunny](https://mediabunny.dev/guide/reading-media-files) で音声の一覧を調べ、R5 で再生対象を
  決める。R7 のキャッシュを照合し、有効な結果があれば WebCodecs の有無や解析設定にかかわらず適用する。
  新たに解析するときだけ `AudioDecoder` で音声を少しずつ復号する。
- **Rationale**: 保存済みの値から補正量を求めるのに復号は要らない。解析が有効で結果を読み出せないときだけ
  [復号の可否](https://developer.mozilla.org/en-US/docs/Web/API/AudioDecoder/isConfigSupported_static)を調べる。
  `AudioDecoder` がなければ PCM を含めて解析せず、形式に非対応なら形式を添え、いずれも補正されないことを
  伝えて元の音量で再生する。オプトアウト中の扱いは [Worker 契約](./contracts/loudness-worker.md) に従う。
- **順序**: 先頭から末尾まで、1つの復号器で順に処理する。区間に分けて並列に復号しない(理由は R3)。
- **メモリ**: 圧縮ファイルと復号音声は逐次処理する。全体の長さに応じて残すのは R3 のブロック集計値である。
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

**24ビットの PCM**: Chrome 159 と Edge 159 では、`pcm-s24` を復号した `AudioData` の `copyTo` を呼ぶと、例外ではなく
タブごと落ち、再生もできなくなる(実測。WAV、MKV、MOV のどれでも起き、32ビットの PCM と24ビットの FLAC では
起きない)。Worker の中でも防げないため、下の桁に0を足して32ビットに広げ、`pcm-s32` として復号する。値は変わらず、
解析結果は3ブラウザとも、同じ音の16ビットの WAV と一致した。ブラウザ名では判定せず、どのブラウザでも同じに扱う。

**長さ0の音声**: Firefox 162 は、Vorbis の最初に長さ0の `AudioData` を返し、その `copyTo` は `RangeError` になる
(実測)。音は含まれないので、計算に渡さずに閉じる。

再生できて解析できない形式には、Chrome と Edge での MP4、MOV、MKV のビッグエンディアンの PCM と MOV の Vorbis、3ブラウザでの
Ogg の FLAC がある(R5)。HE-AAC(2ch)は、3ブラウザとも復号できた。xHE-AAC と、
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

- **Decision**: ファイルに音声があるかと、ブラウザがそのうちどれを再生するかを別々に判定する。
  `loadedmetadata` 以降、[音声の有効状態](https://developer.mozilla.org/en-US/docs/Web/API/AudioTrack/enabled)が
  分かる場合はそれを優先し、音声の切り替えは行わない。取得できない場合は次の規則を使う。
  [canPlayType](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/canPlayType) は再生候補を絞る
  手掛かりにとどめる。解析用の復号器の有無で再生対象やキャッシュのキーを変えない。

  | エンジン | ネイティブの選択を取得できないときの規則 |
  |----------|-------------------------------------------|
  | Chromium、MP4/MOV | 有効な音声のうち再生できる最初のもの。有効な音声がどれも非対応のとき、または映像だけが有効なときは、どの音声も選ばれない(無効な対応音声は使わない)。映像と音声がすべて無効ならフラグを無視する |
  | Chromium、その他 | ファイル内で最初の再生可能な音声 |
  | Firefox | ファイル内で最初の再生可能な音声(フラグは無視) |

  再生可能かどうかは、MP4/MOV と、それ以外(Matroska、WebM、Ogg)に分けて `canPlayType` で調べる。答えと実際が合わない
  形式は、下の「形式ごとの実測」の結果を使う。単体の MP3 や FLAC だけに対応するブラウザでは、この答えだけだと、
  鳴っている音声を「再生されない」と誤る。映像の入っていないファイルは、ブラウザが開けた時点でどれかの音声が
  再生されるので、再生可能と分かる音声がなくても、最初の有効な音声(なければ先頭の音声)が再生されるものとする。
  映像のある動画では、この推測をしない。

- **Rationale**: `audioTracks` は Chrome と Firefox で既定では使えない。異なる音程の2音声を入れた
  ファイルで、実際に鳴る音声を実測した。MP4 で2番目だけが有効な場合、Chrome と Edge は2番目、
  Firefox は1番目を再生した。WebM では、3ブラウザとも既定フラグに関係なく1番目を再生した。
  MP4 で映像だけを有効にすると、Chrome と Edge は無音、Firefox は1番目を再生した。すべて無効にすると、
  3ブラウザとも1番目を再生した。いずれも上の表と一致する。
- **混在例**: 有効な AC-3 と無効な AAC の MP4 は、Chrome 159 では音声が再生されず、Edge 159 では AC-3 が、
  Firefox 162 では AAC が再生された(実測)。Chrome では無効な AAC を解析せず、FR-045 を適用する。[Chromium の選択処理](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/media/filters/ffmpeg_demuxer.cc)
  には無効な対応音声を選ぶ場合もある。配布版で AAC の再生を確認できたら、表の規則を改める。
- **形式ごとの実測**: 映像と1つの音声を入れたファイルを素の `<video>` で再生し、出力を調べた(Chrome 159、Edge 159、
  Firefox 162)。Chrome と Edge の結果は同じだった。「解析不可」は、鳴るが `AudioDecoder` が対応しないか、
  Mediabunny から設定を得られないもので、FR-015 の解析できない形式として伝える。

  | 入れ物と音声 | Chrome、Edge | Firefox |
  |--------------|--------------|---------|
  | MP4/MOV の `pcm-s16`、`pcm-s24`、`pcm-s32`、`pcm-f32` | 鳴る | 鳴らない |
  | MOV の `pcm-u8`、A-law、µ-law | 鳴る | 鳴らない |
  | MP4/MOV の `pcm-s16be`、`pcm-s24be` | 鳴る(解析不可) | 鳴らない |
  | MP4/MOV の `pcm-s32be`、`pcm-f32be`、`pcm-f64`、`pcm-f64be`、MOV の `pcm-s8` | 鳴らない | 鳴らない |
  | MP4 の Vorbis | 鳴る | 鳴らない |
  | MOV の Vorbis(`msVo`) | 鳴る(解析不可) | 鳴らない |
  | MKV の `pcm-u8`、`pcm-s16`、`pcm-s24` | 鳴る | 鳴る |
  | MKV の `pcm-s32`、`pcm-f32`、A-law、µ-law | 鳴る | 鳴らない |
  | MKV の `pcm-s16be`、`pcm-s24be` | 鳴る(解析不可) | 雑音になる |
  | MKV の `pcm-s32be`、`pcm-f64`、MP2 | 鳴らない | 鳴らない |
  | Ogg の FLAC | 鳴る(解析不可) | 鳴る(解析不可) |

  Firefox は、鳴らない音声を持つ MOV の一部を開けない。雑音になる音声は元の音と大きさが違うので、鳴らないものとして
  扱い、解析も補正もしない。WAV は、`pcm-s32` と `pcm-f32` を含めて3ブラウザとも鳴る。WAV での対応は MKV に当てはまらないため、
  `canPlayType('audio/wav')` は使わない。
- **Mediabunny が形式を答えない音声**: MKV の A-law と µ-law は `A_MS/ACM` として入り、Mediabunny は形式を `null` とする。
  同じ `A_MS/ACM` でも ADPCM や WMA は鳴らないので、`CodecPrivate` にある WAVE の形式番号を自分で読んで見分ける。
  パケットは Mediabunny で読めるので、形式、周波数、チャンネル数だけの設定で復号できる。MOV の Vorbis は、
  サンプルの種類(`msVo`)で見分ける。ほかの `null`(MKV の MP2 など)は、鳴らないものとする。
- **映像も音声も見つからないファイル**: Mediabunny は Ogg の FLAC を音声と認識せず、何も返さない。ブラウザが開けたなら
  音声が鳴っているので、構造を読めないファイルと同じに扱い、補正されないことを伝える。
- **検証**: 混在例、映像だけが有効な例、音声なし、無音の音声を個別に用意する。まず同じブラウザで素の
  `<video>` の出力を調べ、音程で識別できる合成音を使って選択規則を検証する。アプリ側で再生する音声、
  解析の呼び出し、キャッシュのキー、通知を比較する。更新で食い違えば対象版の規則を修正して再検証する。
  Chrome と Edge では、再生中の `webkitAudioDecodedByteCount` で無音の音声(0 より大きい)と再生されない音声
  (0 のまま)を見分けられる(実測)。再生前はどちらも 0 で、`captureStream()` の音声の数も混在例では 1 になるため、
  補正を決める手掛かりにはならない。どちらもアプリでは使わず、テストでだけ使う。
- **Alternatives considered**: 対応形式が1つでもあればそれを解析する方法は、上記の混在例で誤る。
  出力レベルで判定するとミュートや無音を区別できず、再生前に補正を決める要件にも合わない。

## R6. 動画の切り替えと再生可否の判定

- **Decision**: 新しいメディアは、別の `<video>` 要素で先に読み込む。`loadeddata` が発生したら切り替え、
  `error` なら破棄する。メディア、動画データ、要素を1つの「セッション」にまとめ、丸ごと入れ替える。
  iOS と iPadOS では再生前に `loadeddata` が発生しないことがあるため、`loadedmetadata` の後に一定時間待って
  受け入れる。この代わりの処理は、`navigator.platform` と `maxTouchPoints` で見分けた iOS と iPadOS だけで使う。
  ほかの環境では、読み込みに時間がかかっているだけで後から `error` が発生することがあり、時間だけで受け入れると
  FR-005 に反して元の再生が途切れるため、どちらかのイベントが発生するまで元の再生を続ける。
- **Rationale**: FR-005 は、新しいファイルが非対応のとき元の再生を途切れさせないことを求める。
  セッション単位の入れ替えは、FR-028(以前のデータを使わない)も構造的に満たす。
- **Alternatives considered**: 1つの要素の `src` を差し替える(失敗時に元の再生が途切れる)。
  `canPlayType` だけで判定する(ファイルの中身までは分からない)。

## R7. ファイルの同一性と保存先

- **Decision**: 名前、大きさ、更新日時、[Blob.slice](https://developer.mozilla.org/en-US/docs/Web/API/Blob/slice)
  で切り出した部分の SHA-256 を [FileId](./data-model.md#fileid) にまとめる。位置にはこの識別子を、
  解析結果にはさらに音声と計算方法の版を使う。設定は `localStorage`、記録は IndexedDB に保存する。
- **Rationale**: 読む量は最大 192 KiB。照合しない部分だけの変更は同一視する(FR-018)。位置と解析結果を
  分けることで、同じファイルの別音声や旧版の解析結果を使わずに位置を引き継げる。
- **保存期間**: 永続化の許可は求めない。位置は再生中から記録し、終了時の書き込みだけに頼らない
  ([IndexedDB のトランザクション](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB))。
  ブラウザによる削除や読み出し失敗は記録なしとして扱う。保存失敗でも今回の補正は維持する。
- **Alternatives considered**: 全体の照合は再生前に全バイトを読むため採らない。名前だけの照合では
  サイズや更新日時の違いを見落とす。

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
- **同名の字幕**: 指定時に [FileList](https://developer.mozilla.org/en-US/docs/Web/API/FileList) の順で番号を
  振り、同じ名前で読み込めた最大の番号を残す。希望言語がないときに使う読み込み成功順とは分ける。
  選択中の字幕を置き換えたら、次の `cuechange` を待たず現在時刻の文を更新する。
- **Alternatives considered**: 完了のたびに上書きする方式では、先に指定した大きなファイルが後から
  修正版を消してしまう。全件の完了を待つ方式では再生中の追加が遅れる。

## R10. 全画面、メディアキー、フレーム送り

- **全画面**: `document.documentElement` を `requestFullscreen` で表示する。shadcn/ui のポップオーバー、
  ダイアログ、通知は `body` の直下に描かれるため、プレーヤーの要素だけを全画面にすると見えなくなる。
  ページ全体なら、3ブラウザとも見えることを実測した。iPhone では使えないため、
  `webkitEnterFullscreen` を使い、Safari の操作部を許容する(FR-008)。
- **メディアキー**: Media Session API の `play`、`pause`、`stop` を登録し、`stop` は一時停止とする。
  Android の Firefox には対応する操作画面がない(MDN の互換性データ)。
- **フレーム送り**: フレームレートは、動画本体から求めた値、検証済みの `.info.json` の `fps`、30 fps の順に採用する。
  動画本体から求めた値があるときは、フレームの番号で動かす。
  - **動画本体からの求め方**: Mediabunny の `computePacketStats(100)` の平均を、10、12、12.5、15、20、24000/1001、24、25、
    30000/1001、30、48、50、60000/1001、60、120000/1001、120 fps のうち差が 0.05% 以内のものに揃える。該当がなければ平均のまま使う。
    WebM の時刻は 1 ms 単位なので、平均には誤差が残る(23.976 fps の先頭 50 個で 0.02%、
    15 fps の先頭 100 個で 0.005%)。
  - **`.info.json` を先に使わない理由**: yt-dlp は YouTube の `fps` を整数にするため、23.976 fps でも 24 になる。
    23.976、29.97、60 fps の 15〜30 分の動画を先頭、中間、終わり近くで調べると、揃えた値では3ブラウザの計 216 回とも
    1フレーム動いた。整数の `fps` と、揃えない平均では、番号の誤差が半フレームに近い時刻で、動かない回と2フレーム
    動く回が混ざった(実測)。
  - **移動先**: `requestVideoFrameCallback` の `mediaTime` から現在のフレームの番号を求め、隣の番号のフレームの中央
    `(番号 + 0.5) ÷ fps` へ移動する。境界を指定すると、丸め誤差で同じフレームに留まることがある。
  - **番号の求め方**: `mediaTime` はふつうフレームの開始時刻なので、`mediaTime × fps` を四捨五入する。Firefox は
    シークの後にシーク先の時刻をそのまま返すため、`currentTime` との差が 0.5 ms 未満なら
    `floor((mediaTime + 0.6 ms) × fps)` とする。
  - **一時停止したとき**: 表示中のフレームの中央へ位置を揃える。Firefox は、一時停止の直後に `mediaTime` より
    1〜2フレーム先を表示していることがあり、揃えないと最初の1回が動かない、または2フレーム以上動く。
  - **`mediaTime` が古いとき**: 背面のタブ、1フレームが長く続く動画、映像より音声が長いファイルでは、`mediaTime` が
    現在位置から大きく遅れることがある。`currentTime` との差が 0.25 秒を超えたら `mediaTime` を使わず、位置を揃えない。
    フレーム番号は `floor(currentTime × fps)` とする。音声だけが長く残る末尾では、`,` で表示が変わらないことがある。
    0.25 秒は実測で決めた値ではないので、実装時の E2E テストで確かめる。
  - **実測**: フレーム番号を焼き込んだ 23.976、30、60 fps の動画で、一時停止の後に続けて動かし、表示をスクリーン
    ショットで調べた。3ブラウザの計 216 回とも、ちょうど1フレーム動いた。揃えたことによる表示の変化は、Chrome と
    Edge ではなく、Firefox では最大2フレームだった。末尾からとシークの後も、29.97 fps の動画と、開始が 12 ms
    ずれた動画を加えて確かめた。`mediaTime` に1フレーム分を足し引きするだけの方法は、Firefox では動かない回と
    2フレーム動く回が混ざったため採らない。
  - **動画本体から求められないとき**: 位置を揃えず、`currentTime` から `.info.json` の `fps` の1フレーム分、それもなければ
    1/30 秒動かす。可変フレームレートの動画と、揃える値のない動画では、1フレームにならないことがある。
- **末尾の動作(実測)**: 3ブラウザとも、末尾に達すると `pause`、`ended` の順に発生し、`pause` の時点で
  `video.ended` は `true` である。その後にシークしても、`play()` を呼ぶまで止まったままになる。
- **Decision**: 全画面の `Esc` と末尾の `,` は状態で分岐する。全画面の終了は
  [fullscreenchange](https://developer.mozilla.org/en-US/docs/Web/API/Document/fullscreenchange_event) で確認し、
  [Popover](https://base-ui.com/react/components/popover) と [Dialog](https://base-ui.com/react/components/dialog)
  の開閉は独立に管理する。末尾の1フレーム戻しは一時停止に移る。
- **`Esc` の実測**: ポップオーバーとダイアログの両方で確かめた。Playwright で送った `Esc` は、Chrome と Edge では
  画面に届き、部品に渡すと全画面のままメニューが閉じた。キャプチャ段階で止めて `exitFullscreen()` を呼ぶと、
  1回目は全画面だけ、2回目でメニューが閉じた。Firefox はブラウザが先に全画面を終え、1回目の `Esc` は画面に
  届かなかった。どの経路でも、全画面の終了だけではメニューも一覧も閉じなかった。
- **Rationale**: ブラウザが先に全画面を終了しても、表示中の一覧は引き続き操作できる。末尾からの通常の
  シークは自動再開するが、フレームを確認する人には移動先で止まる必要がある。
- **Alternatives considered**: メニューから先に閉じる処理と、すべての移動を同じ再開処理に通す方法は
  それぞれ US3-13 と US3-7 を満たさない。

## R11. 自動再生の拒否

- **Decision**: `play()` が `NotAllowedError` で拒否されたら、準備済みのセッションを保ったまま再生ボタンを
  表示する。押されたら `play()` だけを呼ぶ。
- **Rationale**: 位置と音量は `play()` の前に設定済みなので、再解析も再読み込みも要らない(FR-003)。

## R12. 開いた後のオフライン動作と CSP

- **Decision**: 動的 `import` を使わず、[Vite のインライン Worker](https://vite.dev/guide/features.html#web-workers)
  で本体に埋め込み、Blob から起動する。フォントは端末のものを使う。Service Worker は使わない。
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
  (キー操作の一覧)、スライダー(音量)、進み具合に使う。シークバーは、heatmap、チャプターの区切り、
  画像を重ねるため、Tailwind で自作する。通知は、複数を並べて示すため、Base UI の Toast を直接使う
  ([画面と操作](./contracts/ui-operations.md) の「見た目」)。
- **キー操作との両立(実測)**: shadcn/ui のスライダーなどは、矢印キーを自分で処理する。ウィンドウの
  キャプチャ段階で先に受け取って伝播を止めると、値は変わらず、splayer のコマンドだけが動いた。設定画面の中だけは
  先に受け取らず、部品とブラウザに任せる(利用者の判断)。
- **状態の管理**: [useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) で小さな
  ストアを読む。変更がない間は同じスナップショットを返す。再生位置のように細かく変わる表示は直接更新する。
- **型検査(実測)**: shadcn のひな型は TypeScript 6 を使うが、生成された部品は TypeScript 7.1 でも型検査を
  通った。ひな型の ESLint と Prettier は使わない。
- **Alternatives considered**: 部品の土台を Radix にする(現在の shadcn の既定は Base UI)。Media Chrome などの
  既製の操作部(長押し、heatmap、キー操作が仕様と異なり、上書きが多くなる)。
- **ライセンス**: Mediabunny は MPL-2.0 である。改変せずに使い、ライセンス表記を配信物に含める。

## R14. 再生開始の条件と検証

- **Decision**: セッションごとに再生開始を1か所で判断する。実際に解析する経路では、解析の完了と
  動画データの読み込み完了の両方を待つ。この間は解析が先に終わっても FR-044 を適用する。オプトアウトで
  待機を抜けるときは、すでに得た結果を保つ。詳細は [状態遷移](./data-model.md) に定める。
- **Rationale**: 終了順が逆でも、通知、音量、開始位置、再生開始の回数が変わらない。以前のセッションの
  完了通知を破棄すれば、切り替え後に前の字幕や補正が反映されることもない。
- **Alternatives considered**: 解析の終了だけでキー操作を有効にすると、追加データを待つ間にシークが通る。
  全経路で待つとキャッシュ利用時やオプトアウト時の開始を遅らせる。
- **検証**: 解析と読み込みを任意の順に完了させる単体テストと、配信物を使う E2E に分ける。
  SC-011 のキャッシュありは、同じテストの中で起動した通常の Firefox で記録を作り、
  [IndexedDB を含む保存状態](https://playwright.dev/docs/api/class-browsercontext#browser-context-storage-state)
  を、同じオリジンのまま機能を無効にした Firefox に渡す。配列のキー、`lufs` の小数と `null`、ファイルの更新日時が
  変わらずに引き継がれ、無効にした側の Worker に `AudioDecoder` がないことを確かめた(実測)。[Playwright の Firefox](https://playwright.dev/docs/browsers#firefox)
  と通常版は検証記録で区別する。自動化できない操作は [手動の確認](./quickstart.md#手動の確認) に分ける。

## R15. 長さが記録されていない動画

- **対象**: ブラウザの `MediaRecorder` や画面録画ソフトが作る WebM には、全体の長さが記録されていないものがある。
  Chrome 159 と Edge 159 では `video.duration` が無限大になり、末尾まで再生するかシークして初めて、実際の長さに変わる。
  Firefox 162 は、開いた時点で長さを求める(実測)。
- **Decision**: `video.duration` が有限の値でないときだけ、Worker に長さを調べさせる(Mediabunny の `computeDuration`)。
  結果はセッションに持ち、`video.duration` が有限の値になったら、そちらを使う。オプトアウト中も、解析結果の記録が
  あるときも調べる。
- **再生の開始を待たせない理由**: 長さを求めるには、ファイルを最後まで読む必要がある。30分の素材で、28 MB の Opus なら 0.06 秒、
  2.3 GB の動画なら 2.8 秒かかった(Node.js で実測)。すぐに再生する場合(FR-014、FR-038)に遅らせないよう、構造の調査とは
  別に求め、分かった時点で表示する。
- **シーク(実測)**: Chrome と Edge は、`duration` が無限大の間も、`currentTime` を設定すればその位置に移る。末尾より先を
  指定すると、末尾に移り、`duration` が実際の長さに変わる。
- **Alternatives considered**: 末尾より先へシークして、ブラウザに長さを求めさせる(再生を始める前か再生中に位置が動き、
  保存した位置への移動や状態の遷移と競合する)。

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
