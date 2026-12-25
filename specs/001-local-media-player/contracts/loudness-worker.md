# Contract: ラウドネス解析 Worker

画面側と解析 Worker のやり取り。対象は FR-010、FR-014〜FR-017、FR-038、FR-039。

Worker はファイルを1つ扱うごとに起動し、中止するときは `terminate()` する。中止の要求は送らない。

## 画面側 → Worker

| メッセージ | 内容 |
|------------|------|
| `inspect` | `file`、`rule`(`chromium` / `first-supported` / `{ nativeIndex }`)、`playable`(コーデックごとの再生可否) |
| `analyze` | 直前の `inspect` で選んだ音声を解析する |
| `decoded` | `id`、`channels`(チャンネルごとの `Float32Array`、所有権を移す)、`sampleRate` |
| `decode-failed` | `id` |

## Worker → 画面側

| メッセージ | 内容 |
|------------|------|
| `inspected` | `track`(`AudioTrackInfo` または `null`)、`videoFps`(number または `null`) |
| `progress` | `ratio`(0〜1、減らない)。1秒に10回程度まで |
| `decode` | `id`、`buffer`(30秒ぶんの小さなメディアファイル)。代替経路でだけ使う |
| `done` | `lufs`(number または `null`) |
| `failed` | `reason`(`unsupported` / `error`)、`codec`(分かる場合) |

`inspect` がファイルの構造を読めないときは、`failed`(`unsupported`)を返す。音声がないと確認できたとき
だけ `track: null` を返す。`codec` が分からないときは、画面側がファイルの拡張子を形式として示す。

## 手順

```text
inspect ─▶ inspected ─▶ キャッシュを読む ─┬─ 結果あり ─▶ 補正して再生
                                          ├─ なし・オプトアウト中 ─▶ 元の音量で再生
                                          └─ なし・解析が有効 ─▶ analyze ─▶ progress… ─▶ done / failed
```

オプトアウト中は、`inspect` やキャッシュの読み出しに失敗しても通知しない。

## 音声の選択

[research.md の R5](../research.md) の規則に従う。`AudioDecoder` と `canPlayType` のどちらかが対応を
示した形式を、対応トラックとみなす。

## 計算

- 100 ms ごとに、K 特性で重み付けしたエネルギーをチャンネルの重みつきで合計する。
- 400 ms ブロックを 100 ms ずつずらして作り、-70 LUFS 以下を除いた後、平均より 10 LU 低い値以下を除く。
- 残るブロックがなければ `lufs: null` とする。
- 全体を4つの区間に分けて並列に復号する。先頭以外の区間は 0.5 秒手前から復号し、その分のエネルギーは
  捨てる。

## 復号の経路

1. `AudioDecoder` が対応していれば、Worker の中で復号する。
2. 対応していなければ、30秒ごとに `decode` を送り、画面側が `OfflineAudioContext` で復号して返す。
   先頭以外は1秒手前から含める。`decodeAudioData` は Worker で使えないため、画面側で行う。
3. 途中で失敗したら、それまでの結果は使わず `failed` を返す。

## 検証の基準

| 項目 | 基準 |
|------|------|
| EBU Tech 3341 の統合ラウドネス用の信号 | 期待値 ±0.1 LU |
| テスト用ファイルと ffmpeg `ebur128` の差 | 0.1 LU 以内 |
| 区間を分けた場合と分けない場合の差 | 0.01 LU 以内 |
| 2つの復号経路の差 | 0.1 LU 以内 |
| 補正後の出力 | -24 LUFS ±0.5 LU(SC-001) |
