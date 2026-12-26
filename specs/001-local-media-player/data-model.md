# Data Model: ローカルメディアプレーヤー

**Plan**: [plan.md](./plan.md) | **Research**: [research.md](./research.md)

時刻と長さの単位は、特に断らない限り秒とする。

## 保存するデータ

### Settings(`localStorage`、キー `splayer.settings`)

| 項目 | 型 | 初期値 | 検証 |
|------|----|--------|------|
| `version` | `1` | `1` | 異なる場合は初期値を使う |
| `volume` | number | `1` | 0〜1 |
| `muted` | boolean | `false` | |
| `rate` | number | `1` | 0.25〜2、0.25 刻み |
| `captionsOn` | boolean | `false` | |
| `captionLang` | string \| null | `null` | BCP 47 の言語タグ。利用者が言語の分かる字幕を選んだときだけ変える |
| `analyzeLoudness` | boolean | `true` | `false` がオプトアウト |
| `doubleTapSeconds` | integer | `10` | 1 以上 |

- 項目ごとに検証し、不正な項目だけを初期値に戻す。
- 長押しによる2倍速と、字幕の一時表示は保存しない(FR-022、FR-035)。

### FileId

`名前`、`大きさ`、`更新日時(ミリ秒)`、`中身の一部の SHA-256` を、この順で配列にして JSON 文字列にする。
大きさを `n` バイト、`b = 65536` とする。`n ≤ 3b` なら全体を1回、超える場合は開始位置が
`0`、`floor((n - b) / 2)`、`n - b` の各 `b` バイトをこの順につないで照合する。

4条件がすべて一致すれば照合範囲外だけの違いは同一視する。1つでも違えば別ファイルとし、以前の解析結果と
再生位置は使わない(FR-018)。識別子を作れなければ両方とも読み書きせず、記録がない場合と同じ手順を取る。

### LoudnessRecord(IndexedDB `splayer`、ストア `loudness`)

| 項目 | 型 | 説明 |
|------|----|------|
| `key` | `[FileId, trackKey, algorithm]` | 主キー |
| `lufs` | number \| null | 統合ラウドネス。`null` は無音などで定まらないことを表す |

- `trackKey` はファイル内の音声の順番(0始まり)とコーデックを合わせた文字列(例 `1:opus`)とする。
- `algorithm` は計算方法の版番号とする。計算または係数を変えたら増やす。
- `key` の3要素が一致し、`lufs` が有限数か `null` の場合だけ再利用する。`null` は測定が完了して値が
  定まらなかった記録であり、再解析しない。欠損、不正な値、読み出し失敗はキャッシュにないものとする(FR-017)。
- 最後まで完了した結果だけを保存する。失敗と中止は保存しない。
- 保存の失敗は通知せず、今回の結果で補正する。

### PositionRecord(IndexedDB `splayer`、ストア `positions`)

| 項目 | 型 | 説明 |
|------|----|------|
| `key` | `FileId` | 主キー |
| `time` | number | 最後に再生していた時刻 |

- 再生中は約5秒ごと、加えて一時停止、シーク、ページを離れるときに保存する。
- `preparing` の間は保存しない。位置を設定する前の 0 秒で、保存済みの位置を上書きしないためである。
- 位置が末尾にあるときは、どの場合も保存しない。末尾を保存すると、次に開いたときに末尾から始まるためである。
- 最後まで再生したら削除する。次は先頭から再生する。再生の途中のエラーでは削除しない。
- 保存と読み出しの失敗は通知しない(ベストエフォート、FR-037)。

## 実行中のデータ

### Session

再生中のメディア1つに関するすべてを持つ。切り替えるときは丸ごと入れ替える(FR-028)。ファイルを開いていない
ときはセッションがなく、ストアは `null` を持つ。

| 項目 | 型 | 説明 |
|------|----|------|
| `file` | File | メディアファイル |
| `video` | HTMLVideoElement | このセッション専用の要素 |
| `fileId` | FileId \| null | 計算できるまで `null` |
| `track` | AudioTrackInfo \| null | ブラウザが最初に再生する音声。確定前、音声のないファイル、どの音声も再生されない動画では `null` |
| `videoFps` | number \| null | 動画本体から求め、標準の値に揃えたフレームレート(`inspected.videoFps`、[R10](./research.md))。求められなければ `null` |
| `measuredDuration` | number \| null | ファイルを調べて求めた全体の長さ(`duration.seconds`、[R15](./research.md))。`video.duration` が有限の値でない間だけ使う。調べ終えるまでと、調べないファイルでは `null` |
| `loudness` | LoudnessState | 下記 |
| `data` | VideoData | yt-dlp のデータ |
| `selectedSubtitle` | string \| null | この動画で利用者が選んだ字幕の `fileName`。選ぶまで `null`。同名の置き換えでも維持する |
| `pendingData` | integer | このセッションで読み込み中の動画データのファイル数。初期値 0、負にはならない |
| `nextInputOrder` | integer | 次に指定された動画データのファイルに割り当てる指定順。初期値 0 |
| `phase` | Phase | 下記の状態のうち、`empty` を除くもの |

### Candidate

再生できるか確かめている途中の新しいメディア。同時に1つだけ持ち、現在のセッションとは別に保つ。

| 項目 | 型 | 説明 |
|------|----|------|
| `file` | File | メディアファイル |
| `video` | HTMLVideoElement | 確かめるための要素 |
| `data` | VideoData | 受け入れる前に読み込めた動画データ |
| `pendingData` | integer | 読み込み中の動画データのファイル数。`Session.pendingData` と同じ規則で増減する |
| `nextInputOrder` | integer | `Session.nextInputOrder` と同じ |

受け入れたら、5項目をそのまま新しい `Session` に移し、読み込み中のファイルの結果もそのセッションに反映する。
再生できない場合と、別のメディアが指定された場合は、読み込み中のものを含めて破棄する。

### AudioTrackInfo

`index`(対応形式だけに絞る前の音声の順番、0始まり)と `codec`(表示にも使う名前)を持つ。チャンネル数と
サンプリング周波数はメタデータと復号後の値が異なりうる。計算には復号した音声の値を使う。

### LoudnessState

| 状態 | 補正 | 利用者への表示 |
|------|------|----------------|
| `pending` | なし | なし |
| `analyzing { progress }` | なし | 進み具合(0〜1) |
| `measured { lufs }` | `min(0, -24 - lufs)` dB | なし |
| `unmeasurable` | 0 dB | なし(無音など) |
| `none` | 0 dB | なし(音声がない、またはオプトアウト中で結果がない) |
| `unplayable { codec }` | 0 dB | 音声があるのにどれも再生されない。形式とその旨をオプトアウト中も示す(FR-045) |
| `unavailable` | 0 dB | 解析が有効で有効な記録がなく、WebCodecs が使えないため補正されないこと |
| `unsupported { codec, sampleRate?, channels? }` | 0 dB | 音声形式(周波数かチャンネル数が原因ならその値も)と、補正されないこと |
| `failed` | 0 dB | 補正されないこと |

`pending` からの分岐は [Worker 契約](./contracts/loudness-worker.md#手順) に従う。再生する音声がなければ
キャッシュは使わない。音声があれば WebCodecs や解析設定の判定より先に記録を照合し、該当する記録から
`measured` または `unmeasurable` に直接移る。補正量は再生を始めた後は変えない(FR-012、FR-017)。

### Phase の遷移

```text
empty ──(メディアを受け入れた)──▶ preparing
preparing ──(準備完了、play() 成功)──▶ playing
preparing ──(準備完了、play() 拒否)──▶ blocked ──(再生ボタン、再生の操作)──▶ playing
playing ◀──(再生 / 一時停止)──▶ paused
playing ──(末尾に到達)──▶ ended ──(再生の操作)──▶ playing(先頭から)
ended ──(通常のシークで末尾より前へ移動)──▶ playing(その位置から)
ended ──(動画で1フレーム戻す)──▶ paused(戻った位置)
empty 以外のすべて ──(メディアのエラー)──▶ empty
```

- **`empty`**: セッションがない状態を指す。`Session.phase` の値としては持たない。
- **`blocked`**: 再生の操作のほかは、`paused` と同じに扱う。
- **末尾に到達**: 達したときに `playing` だったときだけ `ended` にする。`paused` のまま末尾へシークしたときは
  `paused` のままとし、そこから再生の操作をすると先頭から再生する(FR-042)。ブラウザは `ended` の前に `pause` を
  発生させる。`pause` を受けた時点で `video.ended` が `true` なら `paused` に移さず、続く `ended` で判断する。
  末尾からシークしても要素は自動で再生を再開しないため、`play()` を呼ぶ([R10](./research.md))。
- **長押し中に末尾に到達**: `HoldState.wasPaused` が `false` なら `ended`、`true` なら `paused` とする。離しても
  再生を始めない(FR-042)。
- **メディアのエラー**: 受け入れた後に `<video>` が `error` を出したら、再生できなくなったことを伝え、解析中なら
  中止し、動画データごとセッションを破棄する(FR-005)。`play()` が `NotAllowedError` 以外で失敗したときも同じとする。
  ただし、一時停止や切り替えによる中断(`AbortError`)は無視する。
- **再生開始の判断**: `preparing` で位置と音量の準備ができたら、下記の条件で初回の `play()` を1回だけ呼ぶ。
  自動再生が拒否されたら `blocked` で再生操作を待つ。解析や読み込みはやり直さない。
  - 解析を実行した場合は成功・失敗が決まり、かつ `pendingData` が 0 になるまで待つ(FR-014)。解析が有効で、
    ファイルの構造や音声形式が原因で `unsupported` になった場合と、`inspect` の途中で Worker が落ちて `failed` に
    なった場合も含む。
    解析結果を得ても読み込み中なら `preparing` を保つ。待機中は [操作の制限](./contracts/ui-operations.md#1-コマンド)
    を継続し、開始時に最新の音量、ミュート、速度、字幕設定を使う(FR-044)。
  - 解析しない場合(記録あり、オプトアウト、解析機能なし、音声なし、FR-045)は動画データを待たない。
    読み込みは継続し、完了しても再生をやり直さない。
- **読み込みの完了**: 指定を受け付けた時点で対象ファイル数を加算する。結果の反映、古い指定の破棄、
  または読み取り失敗の通知の後、各ファイルにつき1回だけ減算する。破棄したセッションからの完了通知は
  現在のデータ、件数、再生状態を変えない。
- **切り替え**: どの状態でも、新しいメディアは候補として別に読み込む。受け入れたら現在のセッションを
  終了し、解析中なら中止して、新しい `preparing` に入る。非対応なら、候補と一緒に指定されたデータごと
  破棄し、現在のセッションには何もしない。解析中だった場合も、解析を続ける(FR-005)。
- **解析中のオプトアウト**: 解析を中止して `none` とし、すぐに再生を始める。解析が終わり、動画データだけを
  待っているときは、結果を保ったまま、すぐに再生を始める(FR-038)。
- **オプトアウトの解除**: 現在のセッションには影響しない(FR-038)。

### HoldState(長押し)

`rate`(元の速度)と `wasPaused`(一時停止中だったか)を持つ。離したとき、ウィンドウがフォーカスを
失ったとき、ポインター操作が取り消されたときに、元の状態へ戻す(FR-022)。

長押しを始めたときのセッションと操作(`Space` またはポインター)に属し、始めた操作だけが終えられる。そのセッションが終わったら(切り替え、メディアのエラー)、元の状態へ
戻さずに破棄し、次のセッションには引き継がない。新しいセッションは `Settings.rate` の速度で始める。

### VideoData

| 項目 | 型 | 後から追加したとき |
|------|----|--------------------|
| `heatmap` | `{ start, end, value }[]` | `infoOrder` に従い、`.info.json` ごと置き換える |
| `chapters` | `{ start, end, title }[]` | 同上 |
| `fps` | number \| null | 同上。`Session.videoFps` が `null` のときだけ使う |
| `storyboardLayouts` | `{ urls, columns, rows, fps }[]` | 同上。`fps` は書かれていなければ `null` とし、列数と行数だけを使う |
| `infoOrder` | integer \| null | 使っている `.info.json` の指定順。なければ `null`。これより大きい指定順の `.info.json` を読み込めたときだけ置き換える |
| `subtitles` | SubtitleTrack[] | `fileName` ごとに、読み込みに成功したうち `inputOrder` が最大の1件を残す |
| `thumbnail` | `{ blob, width, height } \| null` | 解像度の高いほうを使う |
| `storyboard` | Storyboard \| null | 1場面の画素数が多いほうを使う(比べ方は `contracts/input-files.md`) |

**指定順**: 動画データのファイルには、種類によらず、読み込みを始める前に `nextInputOrder` から通し番号を割り当てる。
同じ指定の中ではファイル一覧の順とする。「後から指定したもの」はこの番号の大きいものを指し、読み込みの完了順には
よらない。読み取れなかったファイルは、読み込み済みのデータを置き換えない。

**検証**: `start` は 0 以上、`end` は `start` より大きいこと、`value` は 0〜1 とする。不正な区間は
その区間だけを捨てる。メディアの長さを超える部分は表示しない。

### SubtitleTrack

| 項目 | 型 | 説明 |
|------|----|------|
| `fileName` | string | セッション内の識別子。拡張子を含む `File.name` の完全一致で判定する |
| `lang` | string \| null | ファイル名から得た言語。なければファイル内の指定 |
| `cues` | `{ start, end, text }[]` | 開始時刻の順。書式の指定は含まない |
| `order` | integer | この名前の字幕を最初に読み込めた順番。0始まり。同名の置き換えで維持する |
| `inputOrder` | integer | このファイルの指定順([VideoData](#videodata) の「指定順」) |

読み込めたときに同名の項目がなければ追加し、あればより大きい
`inputOrder` の結果だけを反映する。失敗した指定は既存項目を消さない。完了順が逆でも最後に指定して
読み込めた字幕が残る(FR-024、FR-027)。置き換えでは `Session.selectedSubtitle`、`Settings.captionsOn`、
`Settings.captionLang` を書き換えない。表示中の字幕なら現在位置の文を直ちに更新する。

**表示する字幕の決め方**(`captionsOn` のとき):

1. 利用者がこの動画で選んだ字幕(`Session.selectedSubtitle`)
2. `captionLang` と言語タグが完全に一致する字幕
3. `captionLang` と主言語が一致する字幕(例: `en` と `en-US`)
4. `order` が最も小さい字幕(一時表示。`captionLang` は変えない)

同じ段階に複数あれば、`order` の小さいものを使う。

### Storyboard

| 項目 | 型 | 説明 |
|------|----|------|
| `sheets` | `{ blob, start, duration, url, width, height }[]` | 複数の場面が並ぶ画像。`width` と `height` は画像の画素数 |
| `columns`、`rows` | integer \| null | 1枚に並ぶ列数と行数。決まらなければ `null` |
| `frameDuration` | number \| null | 1場面の長さ。決まらなければ `null` |
| `inputOrder` | integer | このファイルの指定順([VideoData](#videodata) の「指定順」) |

`null` の項目がある間は、画像を表示しない。

時刻から画像を求める方法は [contracts/input-files.md](./contracts/input-files.md) に定める。

### Notice

再生を止めずに Toast で重ねて表示する通知。

| 項目 | 型 | 説明 |
|------|----|------|
| `kind` | `'unsupported-codec' \| 'unsupported-sample-rate' \| 'unsupported-channels' \| 'unavailable-webcodecs' \| 'analysis-failed' \| 'unplayable-audio' \| 'unplayable-media' \| 'playback-failed' \| 'unreadable-data' \| 'multiple-media' \| 'no-media'` | 通知の種類([画面と操作](./contracts/ui-operations.md#5-表示する文)に対応) |
| `message` | string | 利用者に表示する日本語の文(`src/components/messages.ts` で生成) |
| `detail` | string \| null | ファイル名や音声形式などの補助情報。詳細を持たない通知(`unavailable-webcodecs`、`analysis-failed`、`multiple-media`、`no-media`)では `null` |
