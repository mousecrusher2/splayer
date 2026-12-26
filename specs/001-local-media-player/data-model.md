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

`名前`、`大きさ`、`更新日時(ミリ秒)`、`中身の一部の SHA-256` を、この順で配列にして JSON 文字列に
したもの。1つでも異なれば別のファイルとして扱う(FR-018)。中身の一部は、先頭、中央、末尾の各 64 KiB
とし、192 KiB 以下のファイルは全体を使う。

### LoudnessRecord(IndexedDB `splayer`、ストア `loudness`)

| 項目 | 型 | 説明 |
|------|----|------|
| `key` | `[FileId, trackKey, algorithm]` | 主キー |
| `lufs` | number \| null | 統合ラウドネス。`null` は無音などで定まらないことを表す |

- `trackKey` は、音声の中での順番とコーデックを合わせた文字列(例: `1:opus`)とする(FR-017)。
- `algorithm` は計算方法の版番号とする。計算を変えたら増やし、古い結果を使わない。
- 最後まで完了した結果だけを保存する。失敗と中止は保存しない。
- 保存の失敗は通知せず、今回の結果で補正する。

### PositionRecord(IndexedDB `splayer`、ストア `positions`)

| 項目 | 型 | 説明 |
|------|----|------|
| `key` | `FileId` | 主キー |
| `time` | number | 最後に再生していた時刻 |

- 再生中は約5秒ごと、加えて一時停止、シーク、ページを離れるときに保存する。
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
| `track` | AudioTrackInfo \| null | 再生される音声。音声がない、またはどれも再生できなければ `null` |
| `videoFps` | number \| null | 動画本体から求めたフレームレート(`inspected.videoFps`)。求められなければ `null` |
| `loudness` | LoudnessState | 下記 |
| `data` | VideoData | yt-dlp のデータ |
| `selectedSubtitle` | string \| null | 利用者がこの動画で選んだ字幕の `fileName`。選ぶまで `null` |
| `pendingData` | integer | 読み込み中の動画データの数 |
| `phase` | Phase | 下記の状態のうち、`empty` を除くもの |

### AudioTrackInfo

`index`(音声の中での順番)と `codec`(表示にも使う名前)を持つ。チャンネル数とサンプリング周波数は、
メタデータと復号後の値が異なりうるため持たない。計算では復号した音声の値を使う。

### LoudnessState

| 状態 | 補正 | 利用者への表示 |
|------|------|----------------|
| `pending` | なし | なし |
| `analyzing { progress }` | なし | 進み具合(0〜1) |
| `measured { lufs }` | `min(0, -24 - lufs)` dB | なし |
| `unmeasurable` | 0 dB | なし(無音など) |
| `none` | 0 dB | なし(音声がない、またはオプトアウト中で結果がない) |
| `unplayable { codec }` | 0 dB | 音声形式と、このブラウザでは音声を再生できないこと。オプトアウト中も示す(FR-045) |
| `unavailable` | 0 dB | このブラウザでは補正されないこと(WebCodecs がない) |
| `unsupported { codec, sampleRate? }` | 0 dB | 音声形式(周波数が原因ならその値も)と、補正されないこと |
| `failed` | 0 dB | 補正されないこと |

補正量は、再生を始めた後は変えない(FR-012)。

### Phase の遷移

```text
empty ──(メディアを受け入れた)──▶ preparing
preparing ──(準備完了、play() 成功)──▶ playing
preparing ──(準備完了、play() 拒否)──▶ blocked ──(再生ボタン、再生の操作)──▶ playing
playing ◀──(再生 / 一時停止)──▶ paused
playing ──(末尾に到達)──▶ ended ──(再生の操作)──▶ playing(先頭から)
ended ──(末尾より前へシーク)──▶ playing(その位置から)
ended ──(1フレームの移動)──▶ paused
empty 以外のすべて ──(メディアのエラー)──▶ empty
```

- **`empty`**: セッションがない状態を指す。`Session.phase` の値としては持たない。
- **`blocked`**: 再生の操作のほかは、`paused` と同じに扱う。
- **末尾に到達**: 達したときに `playing` だったときだけ `ended` にする。`paused` のまま末尾へシークしたときは
  `paused` のままとし、そこから再生の操作をすると先頭から再生する(FR-042)。
- **長押し中に末尾に到達**: `HoldState.wasPaused` が `false` なら `ended`、`true` なら `paused` とする。離しても
  再生を始めない(FR-042)。
- **メディアのエラー**: 受け入れた後に `<video>` が `error` を出したら、再生できなくなったことを伝え、解析中なら
  中止し、動画データごとセッションを破棄する(FR-005)。`play()` が `NotAllowedError` 以外で失敗したときも同じとする。
  ただし、一時停止や切り替えによる中断(`AbortError`)は無視する。
- **準備完了の条件**: 解析する場合は、解析が終わり、かつ `pendingData` が 0 であること(FR-014)。
  解析しない場合は、キャッシュの読み出しが済み次第とし、動画データを待たない(FR-038)。
- **切り替え**: どの状態でも、新しいメディアは候補として別に読み込む。受け入れたら現在のセッションを
  終了し、解析中なら中止して、新しい `preparing` に入る。非対応なら、候補と一緒に指定されたデータごと
  破棄し、現在のセッションには何もしない。解析中だった場合も、解析を続ける(FR-005)。
- **解析中のオプトアウト**: 解析を中止して `none` とし、すぐに再生を始める。解析が終わり、動画データだけを
  待っているときは、結果を保ったまま、すぐに再生を始める(FR-038)。
- **オプトアウトの解除**: 現在のセッションには影響しない(FR-038)。

### HoldState(長押し)

`rate`(元の速度)と `wasPaused`(一時停止中だったか)を持つ。離したとき、ウィンドウがフォーカスを
失ったとき、ポインター操作が取り消されたときに、元の状態へ戻す(FR-022)。

### VideoData

| 項目 | 型 | 後から追加したとき |
|------|----|--------------------|
| `heatmap` | `{ start, end, value }[]` | `.info.json` ごと置き換える |
| `chapters` | `{ start, end, title }[]` | `.info.json` ごと置き換える |
| `fps` | number \| null | `.info.json` ごと置き換える |
| `storyboardLayouts` | `{ urls, columns, rows, fps }[]` | `.info.json` ごと置き換える |
| `subtitles` | SubtitleTrack[] | 追加する。同じファイル名なら置き換える |
| `thumbnail` | `{ blob, width, height } \| null` | 解像度の高いほうを使う |
| `storyboard` | Storyboard \| null | 1場面の画素数が多いほうを使う(比べ方は `contracts/input-files.md`) |

**検証**: `start` は 0 以上、`end` は `start` より大きいこと、`value` は 0〜1 とする。不正な区間は
その区間だけを捨てる。メディアの長さを超える部分は表示しない。

### SubtitleTrack

| 項目 | 型 | 説明 |
|------|----|------|
| `fileName` | string | 識別に使う |
| `lang` | string \| null | ファイル名から得た言語。なければファイル内の指定 |
| `cues` | `{ start, end, text }[]` | 開始時刻の順。書式の指定は含まない |
| `order` | integer | 読み込めた順番 |

**表示する字幕の決め方**(`captionsOn` のとき):

1. 利用者がこの動画で選んだ字幕(`Session.selectedSubtitle`)
2. `captionLang` と言語タグが完全に一致する字幕
3. `captionLang` と主言語が一致する字幕(例: `en` と `en-ja`)
4. `order` が最も小さい字幕(一時表示。`captionLang` は変えない)

同じ段階に複数あれば、`order` の小さいものを使う。

### Storyboard

| 項目 | 型 | 説明 |
|------|----|------|
| `sheets` | `{ blob, start, duration, url }[]` | 複数の場面が並ぶ画像 |
| `columns`、`rows` | integer \| null | 1枚に並ぶ列数と行数。決まらなければ `null` |
| `frameDuration` | number \| null | 1場面の長さ。決まらなければ `null` |

`null` の項目がある間は、画像を表示しない。

時刻から画像を求める方法は [contracts/input-files.md](./contracts/input-files.md) に定める。

### Notice

`kind`(種類)、`message`(日本語の文)、`detail`(ファイル名や音声形式)を持つ。再生を止めずに
重ねて表示する。
