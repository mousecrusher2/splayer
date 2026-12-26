# Tasks: ローカルメディアプレーヤー

**Input**: `specs/001-local-media-player/` の設計文書

**Prerequisites**: [plan.md](./plan.md)、[spec.md](./spec.md)、[research.md](./research.md)、[data-model.md](./data-model.md)、[contracts/](./contracts/)、[quickstart.md](./quickstart.md)

**Tests**: 含める。`plan.md` が単体テストと E2E テストを定め、`spec.md` の SC-004、SC-009、SC-011 がブラウザでの確認を求めているため。

**Organization**: ユーザーストーリーごとにまとめる。各ストーリーは、終えた時点で単独で動作を確かめられる。

## 書式: `[ID] [P?] [Story] 内容`

- **[P]**: 同じ Phase の終わっていないタスクに依存せず、ほかのタスクと同じファイルも触らない。並行して進められる
- **[Story]**: 対応するユーザーストーリー(US1〜US7)
- **(依存: …)**: 同じ Phase の中で先に終えるタスク。前の Phase への依存は書かない
- `US1-3` は、`spec.md` のユーザーストーリー1の受け入れシナリオ3を指す
- `R5` は、`research.md` の該当する節を指す

## 共通の決まり

- 値の範囲、形式、規則は `data-model.md` と `contracts/` を正とし、ここには写さない。食い違いを見つけたら、実装で
  吸収せず、先に文書を直す。
- 各ストーリーのテストは実装の前に書き、失敗することを確かめてから実装する。
- 画面の文とボタンの名前は `src/components/messages.ts` に置き、E2E テストもそこから読む。
- 部品の描画中に `<video>` の状態や ref を直接読まない。`useMemo` と `useCallback` は原則として書かない(R13)。
- 動的 `import` を使わない(`contracts/deployment.md`)。
- タスクを1つ終えるごとに `pnpm check` と関係するテストを通し、コミットする。テストを先に書くタスクだけは例外とする。
  対象の関数に、型と例外を投げるだけの仮の中身を置いて `pnpm check` を通し、テストは失敗したままコミットしてよい。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: ビルド、テスト、配信の確認が、中身のない画面で一通り動く状態にする

- [ ] T001 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`.gitignore`、`index.html` を作る。依存は `plan.md` の Technical Context と R13 のとおりに一度に導入し、`oxc-transform-react` は1つの版に固定する。字幕の単体テストで `DOMParser` を使うため、`jsdom` も devDependency に加える。`pnpm-workspace.yaml` の `allowBuilds` と Git に含めないものは `contracts/deployment.md` に、コマンド(`dev` `build` `build:wasm` `fixtures` `check` `test` `test:e2e`)は同文書と `quickstart.md` に従う。`index.html` は `lang="ja"` とする
- [ ] T002 `tsconfig.json`(strict、`@/*` は `src/*`)と `vite.config.ts` を作る。`vite.config.ts` では、React Compiler(`logDiagnostics` を有効)、Tailwind、Vitest、ライセンス一覧の出力(`build.license`)を設定し、`vite preview` が `public/_headers` を読んで同じ応答ヘッダーを付けるようにする(依存: T001)
- [ ] T003 [P] 整形と静的検査の設定を `biome.json` に書く。`src/components/ui/` と生成物は対象から外す
- [ ] T004 [P] `rust-toolchain.toml`、`Cargo.toml`、`Cargo.lock`、`.cargo/config.toml`(`wasm32-unknown-unknown` で `simd128` を有効)、`crates/loudness/Cargo.toml`、`crates/loudness/src/lib.rs`(空の公開関数だけ)を作り、`wasm-pack` で `crates/loudness/pkg/` に出力できるようにする
- [ ] T005 [P] `cloudflare.config.ts` を `contracts/deployment.md` の「設定」の2項目だけで作る。`entrypoint` は書かない
- [ ] T006 [P] `public/_headers` を `contracts/deployment.md` の「応答ヘッダー」のとおりに作る
- [ ] T007 shadcn/ui(Base UI 版)を導入し、`components.json`、`src/index.css`、`src/lib/utils.ts`、`src/components/ui/` の `button.tsx` `popover.tsx` `dialog.tsx` `slider.tsx` `progress.tsx` `toast.tsx` を生成する。ひな型に付く `ThemeProvider` とフォントは使わない(R12)(依存: T001、T002)
- [ ] T008 `playwright.config.ts` を作る。`vite preview` で配信した `dist/` を対象に、`chrome`、`edge`、`firefox` と、`dom.media.webcodecs.enabled` を `false` にした `firefox-no-webcodecs` の4つの project を定義する。最後の1つは `tests/e2e/us2-unavailable.spec.ts` だけを実行する(依存: T002、T006)
- [ ] T009 `src/main.tsx` と `src/components/App.tsx` を、`CSPProvider`(`disableStyleElements`)で包んだ空の画面として作り、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm exec cf deploy ./dist --dry-run` が成功することを確かめる(依存: T003、T004、T005、T006、T007、T008)

**Checkpoint**: 空の画面が CSP の違反なしに開き、アセット専用の配信になることを確かめられる

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのストーリーが使う型、設定、通知、データの受け皿、テストの土台を作る

**⚠️ CRITICAL**: この Phase が終わるまで、どのストーリーにも着手しない

- [ ] T010 [P] 実行中のデータの型を `src/session/types.ts` に書く。形は `data-model.md` の定義に従う: `Session`、`AudioTrackInfo.index`、`AudioTrackInfo.codec`、`LoudnessState`、`Phase`、`HoldState`、`VideoData`、`SubtitleTrack`、`Storyboard`、`Notice`。状態は判別可能な union とし、ありえない組み合わせを作れないようにする
- [ ] T011 [P] 画面の文とボタンの名前を `src/components/messages.ts` に書く。文は `contracts/ui-operations.md` の「5. 表示する文」に従い、すべて日本語にする(FR-041)
- [ ] T012 [P] 設定の読み書きを `src/storage/settings.ts` に実装し、`tests/unit/storage/settings.test.ts` で確かめる。初期値と検証は `data-model.md` の定義に従う: `Settings.version`、`Settings.volume`、`Settings.muted`、`Settings.rate`、`Settings.captionsOn`、`Settings.captionLang`、`Settings.analyzeLoudness`、`Settings.doubleTapSeconds`。保存できない環境でも例外を出さず、その場の値で動かす(FR-035)
- [ ] T013 [P] ファイルの種類の判別を `src/input/classify.ts` に実装し、`tests/unit/input/classify.test.ts` で確かめる。規則は `contracts/input-files.md` の「1. 種類の判別」に従う(FR-002)
- [ ] T014 [P] テスト用メディアの生成を `tests/fixtures/generate.mjs` に書く(`pnpm fixtures`、出力は Git に含めない `tests/fixtures/generated/`)。まず、短い動画(画面と異なる縦横比のものを含む)、音声だけのファイル、再生できないファイル(ALAC の M4A と、壊れた MP4)を作る
- [ ] T015 画面が読むストアを `src/session/store.ts` に作る。現在のセッション(ファイルを開いていなければ `null`)、設定、通知を持ち、`useSyncExternalStore` で読む。再生位置のように細かく変わる値は入れない(R13)(依存: T010、T012)
- [ ] T016 動画データの統合を `src/metadata/video-data.ts` に実装し、`tests/unit/metadata/video-data.test.ts` で確かめる。後から追加したときの扱いは `data-model.md` の定義に従う: `VideoData.heatmap`、`VideoData.chapters`、`VideoData.fps`、`VideoData.storyboardLayouts`、`VideoData.subtitles`、`VideoData.thumbnail`、`VideoData.storyboard`(依存: T010)
- [ ] T017 通知を `src/session/notices.ts` と `src/components/Notices.tsx` に実装する。項目は `data-model.md` の定義に従う: `Notice.kind`、`Notice.message`、`Notice.detail`。Toast で表示し、一定時間で自動的に消す(依存: T010、T011、T015)
- [ ] T018 動画データの読み込みを `src/metadata/load-data.ts` に実装する。種類ごとの読み取り処理を `src/metadata/readers.ts` の表から選び、読み込み中の数を `data-model.md` の `Session.pendingData` に反映し、結果を統合する。読み取れないファイルは名前を示して通知し、残りは使う(FR-027)。読み取り処理そのものは US5〜US7 で表に加える(依存: T016、T017)
- [ ] T019 E2E テストの共通処理を `tests/e2e/support.ts` に書く。ファイルの指定(選択とドロップ)、再生状態の読み取り、操作部の表示の判定を用意する。すべてのテストで、CSP の違反、外部への通信、捕まえていない例外が1件でもあれば失敗にする(FR-004)(依存: T011、T014)

**Checkpoint**: 土台が揃い、ストーリーに着手できる

---

## Phase 3: User Story 1 - ローカルファイルを開いて再生する (Priority: P1) 🎯 MVP

**Goal**: 端末のファイルを指定するだけで再生が始まり、映像に重なる操作部で操作できる

**Independent Test**: 再生可能なファイルを1つ指定し、再生、画面上の操作部による操作、操作部の表示と消去を、通常表示と全画面表示の両方で確かめる

### Tests for User Story 1

- [ ] T020 [P] [US1] FileId の単体テストを `tests/unit/input/file-id.test.ts` に書く。4つの要素のうち1つでも違えば別のファイルになること、192 KiB の前後で読む範囲が変わることを確かめる
- [ ] T021 [P] [US1] 指定の扱いの単体テストを `tests/unit/input/validate-selection.test.ts` に書く。`contracts/input-files.md` の「2. 指定の扱い」の全行を対象にする
- [ ] T022 [P] [US1] 状態の遷移の単体テストを `tests/unit/session/phase.test.ts` に書く。`data-model.md` の「Phase の遷移」の全経路と、許されない遷移を対象にする
- [ ] T023 [P] [US1] 再生と切り替えの E2E テストを `tests/e2e/us1-playback.spec.ts` に書く。対象は US1-1、US1-2、US1-7、US1-8、US1-11、US1-14、指定の扱いの通知(複数の動画、メディアなし)、対象外のファイルの無視、再生の途中のエラーで通知が出てファイルを開いていない状態に戻ること(FR-005)、全画面で途中のエラーが起きた後にボタンで全画面を終えられることとする。途中のエラーは、`<video>` に `error` イベントを送って再現する
- [ ] T024 [P] [US1] 操作部の E2E テストを `tests/e2e/us1-controls.spec.ts` に書く。対象は US1-3〜US1-6、速度の一覧を開いている間は操作部が消えないこと(FR-009)、全画面のままの速度の変更(FR-040)とする
- [ ] T025 [P] [US1] 引き継ぎと自動再生の拒否の E2E テストを `tests/e2e/us1-resume.spec.ts` に書く。対象は US1-9(字幕の言語を除く)、US1-10、US1-12 とする。Playwright の操作は利用者の操作とみなされ、ブラウザの設定を変えても自動再生が拒否されない(3ブラウザで実測)ため、`addInitScript` で最初の `play()` だけを `NotAllowedError` にして再現する

### Implementation for User Story 1

- [ ] T026 [P] [US1] ファイルの識別子を `src/input/file-id.ts` に実装する。要素は `data-model.md` の定義に従う: `FileId.名前`、`FileId.大きさ`、`FileId.更新日時(ミリ秒)`、`FileId.中身の一部の SHA-256`(FR-018)
- [ ] T027 [P] [US1] 指定の検証を `src/input/validate-selection.ts` に実装する。結果は「切り替え」「追加」「拒否(理由)」のいずれかで返す(FR-001)
- [ ] T028 [P] [US1] IndexedDB `splayer` を開く処理を `src/storage/db.ts` に実装する。後から版を上げずに済むよう、最初の版で `loudness` と `positions` の両方のストアを作る。開けないときは例外を出さず、保存先がないものとして扱う
- [ ] T029 [P] [US1] 状態の遷移を `src/session/phase.ts` に実装する。値と経路は `data-model.md` の `Session.phase` と「Phase の遷移」に従う(FR-005、FR-036、FR-042)
- [ ] T030 [P] [US1] 候補のメディアの読み込みを `src/session/load-media.ts` に実装する。R6 のとおり、別の `<video>` 要素で読み込み、受け入れか拒否を返す。捨てるときは object URL と要素を解放する
- [ ] T031 [P] [US1] 音量の適用を `src/playback/volume.ts` に実装する。「利用者の音量 × 補正の倍率」とミュートを要素に設定する。補正の倍率は、US2 が渡すまで 1 とする(FR-013)
- [ ] T032 [P] [US1] 全画面を `src/playback/fullscreen.ts` に実装する。R10 のとおり、対象はページ全体とし、使えない環境では `webkitEnterFullscreen` を使う(FR-008)
- [ ] T033 [P] [US1] 操作部の表示と消去を `src/controls/auto-hide.ts` に実装する。条件は `contracts/ui-operations.md` の「4. 操作部」に従う(FR-009)
- [ ] T034 [US1] 再生位置の保存を `src/storage/positions.ts` に、記録するタイミングの制御を `src/playback/position-tracker.ts` に実装する。項目と規則は `data-model.md` の定義に従う: `PositionRecord.key`、`PositionRecord.time`(FR-037)(依存: T026、T028)
- [ ] T035 [US1] 再生の開始を `src/session/start.ts` に実装する。位置、速度、音量を設定してから `play()` を呼ぶ。拒否されたら準備済みのまま待ち、再生ボタンか再生の操作で `play()` だけを呼ぶ(R11、FR-003)。拒否以外の失敗は `data-model.md` の「メディアのエラー」に従う(依存: T029、T031、T034)
- [ ] T036 [US1] ファイルを開く手順を `src/session/open-files.ts` に実装する。判別、検証、候補の読み込みの順に進め、受け入れたらセッションを丸ごと入れ替え、拒否なら元のセッションに触れない(FR-005、FR-028)。各項目は `data-model.md` の定義に従う: `Session.file`、`Session.video`、`Session.fileId`、`Session.data`。候補の読み込みの途中で次の指定が来たときの扱いは `contracts/input-files.md` の「2. 指定の扱い」に、受け入れた後のエラーの扱いは `data-model.md` の「メディアのエラー」に従う(依存: T027、T030、T035)
- [ ] T037 [US1] コマンドを `src/controls/commands.ts` に作る。このストーリーでは `togglePlay` `pause` `seekTo` `setRate` `setVolume` `toggleMute` `toggleCaptions` `toggleFullscreen` `exitFullscreen` を実装する。メディアを開いていないとき、再生ボタンの表示中、末尾で止まっているときの扱いと、シーク先の範囲は `contracts/ui-operations.md` の「1. コマンド」に従う。`toggleCaptions` は設定を切り替えるだけとし、表示は US6 で加える(依存: T035、T032)
- [ ] T038 [US1] 映像の表示領域を `src/components/VideoSurface.tsx` に実装する。セッションの `<video>` を配置し、操作部の有無で映像の位置と大きさを変えない(依存: T036)
- [ ] T039 [US1] ファイルを開いていない画面とファイル選択を `src/components/EmptyState.tsx` に、ドラッグ&ドロップを `src/components/DropTarget.tsx` に実装する。どちらも複数のファイルを受け付け、再生中にも別のファイルを指定できるようにする(FR-001、FR-026)(依存: T036)
- [ ] T040 [US1] シークバーを `src/components/SeekBar.tsx` に自作する。クリック、タップ、ドラッグでシークし、指した位置の時刻を表示する。再生位置は React を通さず直接更新する(依存: T037)
- [ ] T041 [US1] 音量とミュートの部品を `src/components/VolumeControl.tsx` に、速度の一覧を `src/components/RateMenu.tsx` に実装する。閉じたときに、開いたボタンへフォーカスを戻さない(`contracts/ui-operations.md` の「2. キー操作」)(依存: T037)
- [ ] T042 [US1] 操作部を `src/components/ControlBar.tsx` に組み立てる。FR-006 の操作と、現在位置、全体の長さを並べる。ボタンはマウスやタップで押してもフォーカスを移さない。ファイルを開いていない画面での表示は `contracts/ui-operations.md` の「4. 操作部」に従う(FR-007)(依存: T040、T041、T033)
- [ ] T043 [US1] `src/components/StartButton.tsx`(自動再生が拒否されたときの再生ボタン)を作り、`src/components/App.tsx` にこのストーリーの部品と通知を組み込む。テスト T023〜T025 が3ブラウザで通ることを確かめる(依存: T038、T039、T042)

**Checkpoint**: ファイルを再生するだけのプレーヤーとして使える。US1-13(字幕付きの動画の再生中に非対応の動画を指定)は、字幕が要るため US6 で確かめる。US1-9 のうち字幕の言語の引き継ぎも、言語を選べるようになる US6 で確かめる

---

## Phase 4: User Story 2 - 大きすぎる音を抑えて聴く (Priority: P2)

**Goal**: 再生前に音声全体のラウドネスを測り、-24 LUFS より大きければ最初の瞬間から下げて再生する

**Independent Test**: -24 LUFS より大きいファイルと小さいファイルを再生し、前者の出力が -24 LUFS になり、後者が元のままであることを測って確かめる

### Tests for User Story 2

- [ ] T044 [P] [US2] ラウドネス用の素材を `tests/fixtures/generate.mjs` に加える。大きい音と小さい音、無音、音声なし、5.1ch(チャンネルごとに異なる信号)、異なる音程の2音声(MP4 の有効フラグ2通りと WebM)、37.8 kHz の FLAC、H.264 の映像に AC-3 の音声だけが付いた MP4、30分の Opus、メタデータが 22.05 kHz で復号後が 44.1 kHz になる HE-AAC(Windows の `aac_mf` で `-profile:a 4` とし、ADTS を経て M4A に入れ直す)を作る
- [ ] T045 [P] [US2] 検証用の実装を `tests/unit/loudness/reference.ts` に、EBU Tech 3341 のケース 1〜6 の信号を `tests/unit/loudness/signals.ts` に書く。検証用の実装は規格を直訳し、二乗和を使い回さない(`contracts/loudness-worker.md` の「検証の基準」)
- [ ] T046 [P] [US2] 計算の Rust のテストを `crates/loudness/tests/bs1770.rs` に書く。係数の表が `specs/001-local-media-player/contracts/k-weighting/coefficients.json` とビット単位で一致すること(値の読み取りには、正しく丸める `str::parse::<f64>` を使う)、11.025 kHz のブロックの開始位置、末尾の足りないブロック、2つのゲートの境界、無音で値がないことを確かめる
- [ ] T047 [US2] WASM の計算のテストを `tests/unit/loudness/meter.test.ts` に書く。`contracts/loudness-worker.md` の「検証の基準」のうち、ケース 1〜6、係数の特性と規格の特性の差、周波数による差、検証用の実装との差、かたまりの大きさによる差を、FR-043 の全周波数で確かめる。周波数ごとに並行して実行し、時間がかかりすぎないようにする(依存: T045)
- [ ] T048 [P] [US2] 音声の選択の単体テストを `tests/unit/loudness/select-track.test.ts` に書く。R5 の表の全規則、「既知の限界」の組み合わせ、音声はあるが対応トラックがない場合(FR-045)を対象にする
- [ ] T049 [P] [US2] 解析の単体テストを `tests/unit/loudness/analyze.test.ts` に書く。復号器を差し替え、メタデータではなく `AudioData` の周波数を使うこと、`AudioDecoder` がない場合、非対応のコーデック、表にない周波数、途中での周波数とチャンネル数の変化、復号の失敗で、`failed` の `reason` `codec` `sampleRate` が契約どおりになることを確かめる
- [ ] T050 [P] [US2] 準備の手順の単体テストを `tests/unit/session/prepare.test.ts` に書く。解析と動画データの両方を待つこと、オプトアウト中や解析しない場合は待たないこと、解析中のオプトアウトと切り替えで中止すること、解析が終わって動画データだけを待つ間のオプトアウトでは結果を使ってすぐに始めること、再生できる音声がない場合は待たずに始めること、オプトアウトの解除が現在のセッションに影響しないこと、通知の有無を確かめる
- [ ] T051 [US2] 補正の E2E テストを `tests/e2e/us2-loudness.spec.ts` に書く。対象は US2-1〜US2-6、US2-13、US2-14、無音、音声なし、5.1ch、HE-AAC、補正が必要なファイルで自動再生が拒否された場合(US1-12)、最初のファイルを開く前にオプトアウトできることとする。US2-13 と US2-14 には、解析に時間のかかる30分のファイルを使う。US1-12 は T025 と同じ方法で再現し、ボタンを1回押すと再解析せずに補正された音量で始まることを確かめる。出力は `createMediaElementSource` で録り、T045 の実装で測って SC-001 の範囲に入ることを確かめる(依存: T044、T045)
- [ ] T052 [US2] 音声の選択の E2E テストを `tests/e2e/us2-track-selection.spec.ts` に書く。R5 の実験を再現し、実際に鳴る音声と解析した音声が各ブラウザで一致することを確かめる(US2-8、FR-010)(依存: T044)
- [ ] T053 [US2] 補正できない場合の E2E テストを `tests/e2e/us2-unavailable.spec.ts` に書く。対象は US2-9、US2-11、US2-12 とし、通知が全画面でも見えて自動で消えること、オプトアウト中は出ないことも確かめる。再生できて解析できない形式は、試した範囲になかった(R2)。US2-9 は、埋め込んだ Worker のコードの先頭に、`AudioDecoder.isConfigSupported` が非対応を返す処理を差し込んで再現する。US2-11 は `firefox-no-webcodecs` で実行する(SC-011)。音声を再生できない動画の通知(FR-045)は、AC-3 の MP4 を使って、オプトアウト中も出ることを含めて Chrome で確かめる。Edge は AC-3 を再生できるため対象にせず、Firefox は映像を再生できる場合だけ対象にする(依存: T044)

### Implementation for User Story 2

- [ ] T054 [P] [US2] 係数の表を `crates/loudness/src/coefficients.rs` に書く。先に `python specs/001-local-media-player/contracts/k-weighting/design.py --check` が通ることを確かめ、`coefficients.json` の値を変えずに写す。表にない周波数には値を返さない(FR-043)
- [ ] T055 [US2] フィルター、ブロックの集計、ゲートを `crates/loudness/src/meter.rs` に実装する。`contracts/loudness-worker.md` の「計算」に従い、近似を加えない(FR-010)(依存: T054)
- [ ] T056 [US2] WASM の入口を `crates/loudness/src/lib.rs` に実装し、読み込みを `src/loudness/wasm.ts` に書く。WASM は base64 で埋め込み、`fetch` を使わない(R12)。音声は WASM のメモリに直接書き、書く前に参照が有効か確かめる(依存: T055)
- [ ] T057 [P] [US2] Worker とのメッセージの型を `src/loudness/protocol.ts` に書く。内容は `contracts/loudness-worker.md` の2つの表に従う
- [ ] T058 [P] [US2] 解析する音声の選択を `src/loudness/select-track.ts` に実装する(R5)。対応トラックがなければ、最初の音声の形式を返す(FR-045)
- [ ] T059 [US2] チャンネルの重みを `src/loudness/channel-weights.ts` に実装する。`contracts/loudness-worker.md` の「チャンネルの重み」に従い、並び順の前提は 5.1ch の素材を各ブラウザで復号して確かめる(依存: T044)
- [ ] T060 [US2] 解析を `src/loudness/analyze.ts` に実装する。Mediabunny で音声だけを少しずつ読み、1つの `AudioDecoder` で先頭から順に復号して計算する。ファイルや復号した音声の全体をメモリに載せず、`AudioData` は使い終わるごとに閉じる(FR-039)(依存: T056、T057、T058、T059)
- [ ] T061 [US2] 解析 Worker を `src/loudness/worker.ts` に、起動と終了を `src/loudness/client.ts` に実装する。Worker は本体に埋め込み、ファイルごとに起動して、中止するときは `terminate()` する。ブラウザごとの選択規則とコーデックごとの再生可否は、`client.ts` が求めて渡す(依存: T060)
- [ ] T062 [P] [US2] 補正量の計算と適用を `src/playback/gain.ts` に実装し、`src/playback/volume.ts` に渡す。`volume` を変えられない環境でだけ `GainNode` を使う(R4、FR-011)
- [ ] T063 [US2] 再生の準備を `src/session/prepare.ts` に実装し、`src/session/open-files.ts` と `src/session/start.ts` から使う。手順は `contracts/loudness-worker.md` の「手順」、準備完了の条件は `data-model.md` の「Phase の遷移」に従う。項目と状態は `data-model.md` の定義に従う: `Session.track`、`Session.videoFps`、`Session.loudness`、`LoudnessState.pending`、`LoudnessState.analyzing.progress`、`LoudnessState.measured.lufs`、`LoudnessState.unmeasurable`、`LoudnessState.none`、`LoudnessState.unplayable.codec`、`LoudnessState.unavailable`、`LoudnessState.unsupported.codec`、`LoudnessState.unsupported.sampleRate`、`LoudnessState.failed`。補正量は再生を始めた後に変えない(FR-012、FR-014、FR-015、FR-038、FR-045)(依存: T061、T062)
- [ ] T064 [US2] 解析を待つ間に受け付けないコマンドの扱いを `src/controls/commands.ts` に加える。無視した操作を、再生開始後に実行しない(FR-044)(依存: T063)
- [ ] T065 [US2] 解析の進み具合を `src/components/AnalysisProgress.tsx` に実装し、`src/components/VideoSurface.tsx` に重ねる(FR-015)(依存: T063)
- [ ] T066 [US2] 設定画面を `src/components/SettingsPanel.tsx` に作り、ラウドネスの解析のオプトアウトを置いて、`src/components/ControlBar.tsx` から開けるようにする。普通の部品として実装し、キーボードでも操作できるようにする(FR-038)(依存: T063)
- [ ] T067 [US2] テスト T046〜T053 が通ることを確かめる。続けて、30分の Opus のファイルが最後まで解析され、補正されて再生されることを `tests/e2e/us2-long-file.spec.ts` で3ブラウザについて確かめ、所要時間を記録する。Chrome では解析中のメモリの使用量も記録し、ファイルや復号した音声の全体(30分で約 690 MB)を載せていないことを確かめる(FR-039、SC-010)(依存: T044、T064、T065、T066)
- [ ] T068 [US2] 利用者に、30分の Opus のファイルを Chrome と Edge で初めて開いてもらい、待ち時間が気にならないか確かめてもらう。気になる場合は、結果が変わらない改善だけを行う。結果を `specs/001-local-media-player/quickstart.md` の「待ち時間」の表に書く(依存: T067)

**Checkpoint**: 補正された音量で聴ける。US2-7(オプトアウト中のキャッシュの利用)は US4 で、US2-10(解析中の字幕と heatmap の追加)は US6 で確かめる

---

## Phase 5: User Story 3 - YouTube と同じ感覚で操作する (Priority: P3)

**Goal**: YouTube と同じキー、マウス、タッチの操作で動かせる

**Independent Test**: ファイルを再生した状態で FR-019 と FR-021 の表の操作を順に行い、表のとおりに動くことを確かめる

### Tests for User Story 3

- [ ] T069 [P] [US3] キーの割り当ての単体テストを `tests/unit/controls/keyboard.test.ts` に書く。FR-019 の表の全行に加え、大文字と小文字、修飾キー、押しっぱなし、配列によらない `<` `>` `?`、Mac のチャプター移動を対象にする
- [ ] T070 [P] [US3] フレーム送りの単体テストを `tests/unit/playback/frame-step.test.ts` に書く。フレームレートの採用順と、移動先がフレームの中央になることを確かめる(R10)
- [ ] T071 [P] [US3] キー操作の E2E テストを `tests/e2e/us3-keyboard.spec.ts` に書く。対象は FR-019 の表のうちメディアキーを除く全行、US3-1、US3-2、US3-5〜US3-8、US3-12、設定画面の中にフォーカスがある場合、フォーカスを失ったときの長押しの終了、長押し中に末尾へ達した場合、長押し中の `k` と `>`、末尾での長押し、末尾で止まった後の `←` と `,`、一時停止中に末尾へ移動した後の `←`、メニューとキー操作の一覧を `Esc` で閉じることとする。チャプターの移動は US5 で加える
- [ ] T072 [P] [US3] マウスとタッチの E2E テストを `tests/e2e/us3-pointer.spec.ts` に書く。対象は FR-021 の表の映像の表示領域とシークバーの各行、US3-3、US3-4、US3-9〜US3-11、一時停止中の長押しとする。タッチは、Chrome と Edge では CDP の `Input.dispatchTouchEvent`、Firefox では合成した PointerEvent で行う

### Implementation for User Story 3

- [ ] T073 [P] [US3] 長押しの2倍速を `src/controls/hold.ts` に実装する。元に戻す値は `data-model.md` の定義に従う: `HoldState.rate`、`HoldState.wasPaused`。2倍速は設定に保存しない。末尾に達したときの扱いは `data-model.md` の「Phase の遷移」に、末尾での長押しと、長押し中のほかのコマンドの扱いは `contracts/ui-operations.md` の「1. コマンド」に従う(FR-022、FR-042)
- [ ] T074 [P] [US3] フレーム送りを `src/playback/frame-step.ts` に実装する。フレームレートは `data-model.md` の `VideoData.fps`、`Session.videoFps`、1/30 秒の順に採用する(R10)
- [ ] T075 [US3] `src/controls/commands.ts` に `seekBy` `seekToFraction` `stepFrame` `stepRate` `stepVolume` `beginHold` `endHold` `showKeyHelp` を加える。`chapter` は、US5 まで何もしないコマンドとして置く(依存: T073、T074)
- [ ] T076 [US3] キー操作を `src/controls/keyboard.ts` に実装する。受け取り方、`Space` の扱い、設定画面の中の扱いは `contracts/ui-operations.md` の「2. キー操作」に従う(FR-019、FR-020)(依存: T075)
- [ ] T077 [US3] 映像の表示領域の操作を `src/controls/pointer.ts` に実装し、`src/components/VideoSurface.tsx` に取り付ける。規則は `contracts/ui-operations.md` の「3. 映像の表示領域の操作」に従う(FR-021)(依存: T075)
- [ ] T078 [US3] メディアキーを `src/playback/media-session.ts` に実装する。`stop` は一時停止とする(R10)(依存: T075)
- [ ] T079 [US3] キー操作の一覧を `src/components/KeyHelpDialog.tsx` に実装する。内容は T076 の割り当ての表から作り、二重に書かない(依存: T076)
- [ ] T080 [P] [US3] ダブルタップで移動する秒数の設定を `src/components/SettingsPanel.tsx` に加える。範囲は `data-model.md` の `Settings.doubleTapSeconds` に従い、マウスとタッチで増減できるようにする(FR-030)
- [ ] T081 [US3] キー操作、メディアキー、キー操作の一覧を `src/components/App.tsx` に組み込み、テスト T069〜T072 が3ブラウザで通ることを確かめる(依存: T077、T078、T079、T080)
- [ ] T082 [US3] Windows の Chrome と Edge でメディアキーが効く条件を確かめ、使えない操作と理由を `specs/001-local-media-player/contracts/ui-operations.md` の「6. ブラウザの制約による例外」に確定させる(FR-034、SC-004)(依存: T081)

**Checkpoint**: 画面の操作部に触れずに、YouTube と同じ操作で使える

---

## Phase 6: User Story 4 - 一度解析したファイルをすぐに聴く (Priority: P4)

**Goal**: 解析したことのあるファイルは、解析を待たずに補正された音量で始まる

**Independent Test**: 1つのファイルを解析が終わるまで開き、splayer を閉じて開き直した後に同じファイルを指定し、解析されずに補正された音量で再生されることを確かめる

### Tests for User Story 4

- [ ] T083 [P] [US4] キャッシュの E2E テストを `tests/e2e/us4-cache.spec.ts` に書く。対象は US4-1〜US4-4、US2-7、保存と読み出しの失敗(解析が有効な場合とオプトアウト中)、別の音声の結果と古い計算方法の結果を使わないこととする

### Implementation for User Story 4

- [ ] T084 [P] [US4] 解析結果の保存を `src/storage/loudness-cache.ts` に、計算方法の版番号を `src/loudness/algorithm.ts` に実装する。項目は `data-model.md` の定義に従う: `LoudnessRecord.key`、`LoudnessRecord.lufs`、`LoudnessRecord.trackKey`、`LoudnessRecord.algorithm`。版番号の近くに、計算か係数を変えたら増やすことを書く(FR-016、FR-017)
- [ ] T085 [US4] `src/session/prepare.ts` で、解析の前にキャッシュを読み、最後まで終わった結果だけを保存する。オプトアウト中の読み出しの失敗は通知しない。テスト T083 が3ブラウザで通ることを確かめる(SC-002)(依存: T084)

**Checkpoint**: 同じファイルを開き直すと、待たずに補正された音量で始まる

---

## Phase 7: User Story 5 - 見たい場所を見つけて移動する (Priority: P5)

**Goal**: heatmap、チャプター、ストーリーボードを頼りに、見たい場所へ移動できる

**Independent Test**: heatmap とチャプターを含む `.info.json` とメディアファイルを指定し、グラフと区切りの位置がデータの時刻と一致することを確かめる

### Tests for User Story 5

- [ ] T086 [P] [US5] `.info.json` と `.mhtml` の見本を `tests/fixtures/ytdlp/` に手で書く。FR-025 で表示しない項目、`null` の項目、不正な区間、ストーリーボードの間隔になった `fps`、各場面を色で見分けられる画像を含める。YouTube から取得したものは入れない
- [ ] T087 [US5] `.info.json` の読み取りの単体テストを `tests/unit/metadata/info-json.test.ts` に書く。`contracts/input-files.md` の「3. `.info.json`」を対象にする(依存: T086)
- [ ] T088 [US5] ストーリーボードの単体テストを `tests/unit/metadata/storyboard.test.ts` に書く。`contracts/input-files.md` の「5. ストーリーボード」の、配置の決め方の全段階、複数ある場合の選び方、時刻から場面を求める計算を対象にする(依存: T086)
- [ ] T089 [US5] 移動の E2E テストを `tests/e2e/us5-navigation.spec.ts` に書く。対象は US5-1〜US5-6、チャプターを移動するキー(開始から3秒未満と3秒以上での前への移動を含む)、メディアの長さを超えるデータ、`.info.json` を後から加えたときのストーリーボードとする(依存: T086)

### Implementation for User Story 5

- [ ] T090 [P] [US5] `.info.json` の読み取りを `src/metadata/info-json.ts` に実装し、使わない項目は読み捨てる(FR-025)。検証は `data-model.md` の定義に従う: `VideoData.heatmap`、`VideoData.chapters`、`VideoData.fps`、`VideoData.storyboardLayouts`
- [ ] T091 [P] [US5] ストーリーボードの読み取りと、時刻から場面を求める計算を `src/metadata/storyboard.ts` に実装する。項目は `data-model.md` の定義に従う: `Storyboard.sheets`、`Storyboard.columns`、`Storyboard.rows`、`Storyboard.frameDuration`(FR-031)
- [ ] T092 [US5] T090 と T091 の読み取りを `src/metadata/readers.ts` に加える(FR-023)(依存: T090、T091)
- [ ] T093 [US5] `src/controls/commands.ts` の `chapter(±1)` を実装する。移動先は `contracts/ui-operations.md` の「1. コマンド」に従う。キーの割り当ては US3 にある(依存: T090)
- [ ] T094 [P] [US5] heatmap のグラフを `src/components/Heatmap.tsx` に実装する。横位置はシークバーと同じ「時刻 ÷ 全体の長さ」とする(FR-024)
- [ ] T095 [US5] シークバーを指した位置の表示を `src/components/SeekPreview.tsx` に実装する。時刻とチャプター名を先に出し、画像は用意できたときに加える(FR-031)(依存: T091)
- [ ] T096 [US5] チャプターの一覧を `src/components/ChapterMenu.tsx` に実装する(依存: T093)
- [ ] T097 [US5] `src/components/SeekBar.tsx` に heatmap、チャプターの区切り、T095 の表示を、`src/components/ControlBar.tsx` に現在のチャプター名と一覧を組み込み、テスト T087〜T089 が3ブラウザで通ることを確かめる(SC-006)(依存: T086、T092、T094、T095、T096)

**Checkpoint**: 山や区切りを目印に、目的の場面へ移動できる

---

## Phase 8: User Story 6 - 字幕を表示する (Priority: P6)

**Goal**: yt-dlp で取得した字幕を、言語を選んで映像に重ねて表示する

**Independent Test**: 複数の言語の字幕ファイルを指定し、表示の切り替え、言語の切り替え、表示の時刻を確かめる

### Tests for User Story 6

- [ ] T098 [P] [US6] 字幕の見本を `tests/fixtures/ytdlp/subtitles/` に手で書く。同じ内容を7形式で用意し、二重の実体参照、追記、改行だけの追記、色と位置の指定、重なる表示時刻を含める。言語の判定のため、`-orig` と自動翻訳の名前のものも作る
- [ ] T099 [US6] 字幕の読み取りの単体テストを `tests/unit/metadata/subtitles/parse.test.ts` に書く(`jsdom` 環境)。`contracts/input-files.md` の「4. 字幕」の「検証の基準」と、言語の決め方を対象にする(依存: T098)
- [ ] T100 [P] [US6] 表示する字幕の決定の単体テストを `tests/unit/metadata/subtitles/select.test.ts` に書く。`data-model.md` の「表示する字幕の決め方」の4段階と、一時表示で希望言語が変わらないことを確かめる
- [ ] T101 [US6] 字幕の E2E テストを `tests/e2e/us6-captions.spec.ts` に書く。対象は US6-1〜US6-6、全画面のままの字幕の変更(FR-040)、閉じて開き直した後も選んだ言語が引き継がれること(US1-9)、時刻のずれが 0.5 秒以内であること(SC-008)、一覧の「オフ」、同じ言語の字幕の見分け、「言語不明」を選んでも希望言語が変わらないこととする(依存: T098)
- [ ] T102 [US6] ほかのストーリーと組み合わせた E2E テストを `tests/e2e/us6-combined.spec.ts` に書く。対象は US1-13、US2-10、読み取れない字幕を解析中に加えた場合とする(依存: T098)

### Implementation for User Story 6

- [ ] T103 [P] [US6] `vtt` と `srt` の読み取りを `src/metadata/subtitles/vtt.ts` と `src/metadata/subtitles/srt.ts` に実装する
- [ ] T104 [P] [US6] `ttml` の読み取りを `src/metadata/subtitles/ttml.ts` に実装する
- [ ] T105 [P] [US6] `srv1` `srv2` `srv3` `json3` の読み取りを `src/metadata/subtitles/timedtext.ts` に実装する。追記の扱いは1か所にまとめる
- [ ] T106 [P] [US6] ファイル名とファイルの中身から言語を求める処理を `src/metadata/subtitles/language.ts` に実装する
- [ ] T107 [US6] 形式ごとの読み取りを `src/metadata/subtitles/index.ts` でまとめ、`src/metadata/readers.ts` に加える。項目は `data-model.md` の定義に従う: `SubtitleTrack.fileName`、`SubtitleTrack.lang`、`SubtitleTrack.cues`、`SubtitleTrack.order`(FR-023)(依存: T103、T104、T105、T106)
- [ ] T108 [P] [US6] 表示する字幕の決定を `src/metadata/subtitles/select.ts` に実装する。第1段階は `data-model.md` の `Session.selectedSubtitle` を使う。希望言語は `data-model.md` の `Settings.captionLang` に従い、利用者が選んだときだけ変える(FR-035)
- [ ] T109 [US6] 字幕の時刻の管理を `src/playback/captions.ts` に実装する。R9 のとおり `TextTrack` に登録し、iPhone の全画面でだけブラウザに描かせる(依存: T108)
- [ ] T110 [US6] `src/controls/commands.ts` に `selectCaptions` を加え、`toggleCaptions` を実際の表示につなげる。`selectCaptions` は、選んだ字幕を `data-model.md` の `Session.selectedSubtitle` に記録する。設定の変え方は `contracts/ui-operations.md` の「字幕の一覧」に従う(依存: T109)
- [ ] T111 [US6] 字幕の表示を `src/components/CaptionsOverlay.tsx` に実装し、`src/components/VideoSurface.tsx` に重ねる。操作部が出ている間は、その高さのぶん上に動かす(FR-029)(依存: T109)
- [ ] T112 [US6] 字幕の一覧を `src/components/CaptionsMenu.tsx` に実装し、`src/components/ControlBar.tsx` に組み込む。並びと表示名は `contracts/ui-operations.md` の「字幕の一覧」に従い、言語が分からない字幕は「言語不明」と示す(依存: T110)
- [ ] T113 [US6] `tests/unit/metadata/subtitles/` の単体テストと、`tests/e2e/us6-captions.spec.ts`、`tests/e2e/us6-combined.spec.ts` が3ブラウザで通ることを確かめる(依存: T098、T107、T111、T112)

**Checkpoint**: 7形式の字幕を表示でき、言語の選択が次の動画に引き継がれる

---

## Phase 9: User Story 7 - サムネイルを表示する (Priority: P7)

**Goal**: 映像のない間、サムネイルを表示する

**Independent Test**: サムネイルと `.info.json` を指定し、FR-024 のとおりにサムネイルが表示され、FR-025 のとおりに詳細情報が表示されないことを確かめる

### Tests for User Story 7

- [ ] T114 [P] [US7] サムネイルの E2E テストを `tests/e2e/us7-thumbnail.spec.ts` に書き、見本の画像(`jpg`、`webp`、`png`、大きさの異なるもの)を `tests/fixtures/ytdlp/thumbnails/` に置く。対象は US7-1、US7-2、解像度の高いほうを使うこと、壊れた画像の通知とする

### Implementation for User Story 7

- [ ] T115 [P] [US7] サムネイルの読み取りを `src/metadata/thumbnail.ts` に実装し、`src/metadata/readers.ts` に加える。規則は `contracts/input-files.md` の「6. サムネイル」と `data-model.md` の `VideoData.thumbnail` に従う(FR-023)
- [ ] T116 [US7] サムネイルの表示を `src/components/Thumbnail.tsx` に実装し、解析を待つ間と音声ファイルの再生中に `src/components/VideoSurface.tsx` に表示する(FR-024)。テスト T114 が3ブラウザで通ることを確かめる(依存: T115)

**Checkpoint**: すべてのユーザーストーリーが動く

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: 複数のストーリーにまたがる確認と、配信の準備

- [ ] T117 [P] 切断後の動作の E2E テストを `tests/e2e/offline.spec.ts` に書いて通す。開いた後に通信を切り、解析、中止、再解析、各データの追加ができることを確かめる(SC-005)
- [ ] T118 [P] 配信物のライセンス表記を確かめる。Vite が出力する一覧に Mediabunny(MPL-2.0)、React、Base UI などが含まれることを見て、一覧に載らない Rust のクレートの分を `public/licenses-wasm.txt` に書く
- [ ] T119 `pnpm build` の React Compiler の診断を見て、`src/components/`(`ui/` を除く)に最適化の見送りがあれば直す
- [ ] T120 `pnpm check`、`pnpm test`、`pnpm test:e2e` を全 project で実行し、`specs/001-local-media-player/quickstart.md` の「自動テスト」の表の全行が確かめられていることを照らし合わせる。足りない行があればテストを加える(SC-007、SC-009、FR-033)(依存: T117、T119)
- [ ] T121 [P] EBU Tech 3341 のケース 7 と 8 を、配布されている音声で手動で確かめる。音声はリポジトリに入れず、結果を `specs/001-local-media-player/contracts/loudness-worker.md` の「検証の基準」に書く
- [ ] T122 yt-dlp で取得した実際のデータを使い、`specs/001-local-media-player/quickstart.md` の「実際のデータ」の5項目を Chrome、Edge、Firefox で確かめる(依存: T120)
- [ ] T123 利用者に、30分の Opus のファイルの4通りの待ち時間を評価してもらい、`specs/001-local-media-player/quickstart.md` の「待ち時間」の表を埋める(SC-002、SC-010)(依存: T120)
- [ ] T124 利用者に、`specs/001-local-media-player/quickstart.md` の「自動化できない操作」を試してもらう。あわせて、splayer を開いた直後に何もクリックせずファイルをドロップし、ブラウザが自動再生を拒否したら、再生ボタンを1回押すだけで始まることも確かめてもらう(SC-003)。使えない操作は `specs/001-local-media-player/contracts/ui-operations.md` の「6. ブラウザの制約による例外」に理由を書く(SC-004)(依存: T120)
- [ ] T125 配信の準備をする。`cloudflare.config.ts` の `compatibilityDate` を配信する日付にし、`specs/001-local-media-player/quickstart.md` の「配信の確認」を行う。実際の配信は、利用者の指示と `cf auth login` を待って行い、配信後に応答ヘッダーが `public/_headers` のとおりか確かめる(依存: T120、T118)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1**: すぐに始められる
- **Phase 2**: Phase 1 の後。すべてのストーリーの前提になる
- **Phase 3(US1)**: Phase 2 の後。画面、セッション、コマンドを作るので、ほかのストーリーの前提になる
- **Phase 4〜9(US2〜US7)**: Phase 3 の後。下の表の範囲で順序を入れ替えられる
- **Phase 10**: 届けたいストーリーがすべて終わった後

### User Story Dependencies

```text
Setup ─▶ Foundational ─▶ US1 ─┬─▶ US2 ─┬─▶ US4
                              │        └─▶ US3(秒数の設定と、動画本体のフレームレートだけ)
                              ├─▶ US3
                              ├─▶ US5
                              ├─▶ US6
                              └─▶ US7
```

| ストーリー | 前提 | 理由 |
|------------|------|------|
| US2 | US1 | 再生の開始と音量の適用に加える |
| US3 | US1 | コマンドに加える。T080 は、US2 の設定画面(T066)が要る。US3 を先に進めるなら T066 の枠を先に作る。T074 が使う `Session.videoFps` は US2 の T063 が設定する。それまでは `null` のままとし、1/30 秒で動かす |
| US4 | US2 | 保存するのは US2 の解析結果 |
| US5 | US1 | チャプターを移動するキーの確認だけは、US3 の T076 が要る |
| US6 | US1 | T102 の US2-10 だけは、US2 と US5 も要る |
| US7 | US1 | 解析を待つ間の表示は、US2 があるときに確かめる |

### Within Each User Story

- テストを先に書き、失敗することを確かめる
- 画面に依存しない処理(`src/input/` `src/metadata/` `src/loudness/`)、セッションとコマンド、部品の順に進める
- ストーリーの最後のタスクでテストをすべて通してから、次へ進む

### 同じファイルを変えるタスク

次のファイルは、US2〜US7 のうち複数のストーリーが変える。ストーリーを並行して進めるときは、変更を順に取り込む。

| ファイル | タスク |
|----------|--------|
| `src/controls/commands.ts` | T037、T064、T075、T093、T110 |
| `src/components/VideoSurface.tsx` | T038、T065、T077、T111、T116 |
| `src/components/ControlBar.tsx` | T042、T066、T097、T112 |
| `src/components/SettingsPanel.tsx` | T066、T080 |
| `src/session/prepare.ts` | T063、T085 |
| `src/metadata/readers.ts` | T018、T092、T107、T115 |

---

## Parallel Example

下は `[P]` のタスクの例。`[P]` がなくても、依存するタスクが終わっていて触るファイルが違えば、並行して進められる。

```text
# Phase 2: 互いに独立した土台
T010 src/session/types.ts / T011 src/components/messages.ts / T012 src/storage/settings.ts
T013 src/input/classify.ts / T014 tests/fixtures/generate.mjs

# US1: テスト6件の後、画面に依存しない処理
T026 file-id.ts / T027 validate-selection.ts / T028 db.ts / T029 phase.ts
T030 load-media.ts / T031 volume.ts / T032 fullscreen.ts / T033 auto-hide.ts

# US2: Rust の計算と TypeScript の周辺
T054 → T055 → T056(crates/loudness)
T057 protocol.ts / T058 select-track.ts / T062 gain.ts

# US3
T073 hold.ts / T074 frame-step.ts

# US4
T083 us4-cache.spec.ts / T084 loudness-cache.ts

# US5
T090 info-json.ts / T091 storyboard.ts / T094 Heatmap.tsx

# US6
T103 vtt.ts と srt.ts / T104 ttml.ts / T105 timedtext.ts / T106 language.ts / T108 select.ts

# US7
T114 us7-thumbnail.spec.ts / T115 thumbnail.ts

# US1 の後: US2、US5、US6 は、触るファイルの重なりが少なく、並行して進められる
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 と Phase 2 を終える
2. Phase 3(US1)を終え、ファイルの再生と操作部だけで使えることを確かめる
3. ここで一度、利用者に触ってもらう

US1 だけでは音量は補正されない。splayer の中心の価値が揃うのは US2 までなので、最初に見せる版は US2 まで進めた
ものにしてもよい。

### Incremental Delivery

1. US1: 再生するだけのプレーヤー
2. US2: 補正が入る。T068 で待ち時間を利用者に確かめてもらい、結果によって先に改善する
3. US3: YouTube と同じ操作
4. US4: 開き直したときに待たない
5. US5、US6、US7: yt-dlp のデータを使う

各段階で、それまでのストーリーの E2E テストが通り続けることを確かめる。

---

## Notes

- 利用者の確認が要るのは T068、T123、T124 と、T125 の実際の配信。ほかは自動テストか、作業者の手動の確認で
  完了を判断できる
- テスト対象でない環境(Mac、iPhone、iPad、Android、WebKit2GTK)向けの処理は、機能の有無で分けて T032、T062、
  T058、T109 などに含める。動作の確認はしない(FR-033、FR-034)
- 操作部は独自に作り、ブラウザの標準の操作部は使わない。FR-032 はどちらも認めている
