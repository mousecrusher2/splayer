# Tasks: ローカルメディアプレーヤー

**Input**: `specs/001-local-media-player/` の設計文書

**Prerequisites**: [plan.md](./plan.md)、[spec.md](./spec.md)、[research.md](./research.md)、[data-model.md](./data-model.md)、[contracts/](./contracts/)、[quickstart.md](./quickstart.md)

**Tests**: 含める。`plan.md` が、各ストーリーで先にテストを書いて失敗を確かめる進め方を定め、`spec.md` の SC-004、SC-009、SC-011 がブラウザでの確認を求めているため。

**Organization**: ユーザーストーリーごとにまとめる。各ストーリーは、終えた時点で単独で動作を確かめられる。

## 書式: `[ID] [P?] [Story] 内容`

- **[P]**: 同じ小節(`Tests` と `Implementation` を分けない Phase では同じ Phase)の終わっていないタスクに依存せず、その中のほかの [P] のタスクと同じファイルも触らない。並行して進められる。各ストーリーの `Implementation` は、同じ Phase の `Tests` をすべて終えて失敗を確かめてから始める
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
- E2E テストはほかのテストの実行順に依存させない。保存状態が要るテストは、そのテストの中で作る。
- タスクを1つ終えるごとに `pnpm check` と関係するテストを通し、コミットする。ただし、Phase 1 の T001〜T008(導入済みの検査だけを
  行い、T009 で一通り通す)と、テストを先に書くタスクは例外とする。テストを先に書くタスクでは、対象の関数に型と例外を
  投げるだけの仮の中身を置いて `pnpm check` を通し、テストは失敗したままコミットしてよい。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: ビルド、テスト、配信の確認が、中身のない画面で一通り動く状態にする

- [X] T001 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`.gitignore`、`index.html` を作る。依存は `plan.md` の Technical Context と R13 のとおりに一度に導入し、`oxc-transform-react` は1つの版に固定する。字幕の単体テストで `DOMParser` を使うため、`jsdom` も devDependency に加える。`pnpm-workspace.yaml` の `allowBuilds` と Git に含めないものは `contracts/deployment.md` に、コマンド(`dev` `build` `build:wasm` `fixtures` `check` `test` `test:e2e`)は同文書と `quickstart.md` に従う。`index.html` は `lang="ja"` とする
- [X] T002 `tsconfig.json`(strict、`@/*` は `src/*`)と `vite.config.ts` を作る。`vite.config.ts` では、React Compiler(`logDiagnostics` を有効)、Tailwind、Vitest(T009 の時点ではテストが1件もないため、`passWithNoTests` を有効)、ライセンス一覧の出力(`build.license`)を設定し、`vite preview` が `public/_headers` を読んで同じ応答ヘッダーを付けるようにする(依存: T001)
- [X] T003 [P] 整形と静的検査の設定を `biome.json` に書く。`src/components/ui/` と生成物は対象から外す
- [X] T004 [P] `rust-toolchain.toml`、`Cargo.toml`、`Cargo.lock`、`.cargo/config.toml`(`wasm32-unknown-unknown` で `simd128` を有効)、`crates/loudness/Cargo.toml`、`crates/loudness/src/lib.rs`(空の公開関数だけ)を作り、`wasm-pack` で `crates/loudness/pkg/` に出力できるようにする
- [X] T005 [P] `cloudflare.config.ts` を `contracts/deployment.md` の「設定」の2項目だけで作る。`entrypoint` は書かない
- [X] T006 [P] `public/_headers` を `contracts/deployment.md` の「応答ヘッダー」のとおりに作る
- [X] T007 shadcn/ui(Base UI 版)を導入し、`components.json`、`src/index.css`、`src/lib/utils.ts`、`src/components/ui/` の `button.tsx` `popover.tsx` `dialog.tsx` `slider.tsx` `progress.tsx` `toast.tsx` を生成する。ひな型に付く `ThemeProvider` とフォントは使わない(R12)(依存: T001、T002)
- [X] T008 `playwright.config.ts` を作る。`vite preview` で配信した `dist/` を対象に、`chrome`、`edge`、`firefox` と、`dom.media.webcodecs.enabled` を `false` にした `firefox-no-webcodecs` の4つの project を定義する。最後の1つは `tests/e2e/*.no-webcodecs.spec.ts` だけを実行し、ほかの3つはそれを除く。実行したブラウザの種類と版が結果に残るようにする(依存: T002、T006)
- [X] T009 `src/main.tsx` と `src/components/App.tsx` を、`CSPProvider`(`disableStyleElements`)で包んだ空の画面として作り、`pnpm check`、`pnpm test`、`pnpm build`、`pnpm exec cf deploy ./dist --dry-run` が成功することを確かめる(依存: T003、T004、T005、T006、T007、T008)

**Checkpoint**: 空の画面が CSP の違反なしに開き、アセット専用の配信になることを確かめられる

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのストーリーが使う型、設定、通知、データの受け皿、テストの土台を作る

**⚠️ CRITICAL**: この Phase が終わるまで、どのストーリーにも着手しない

- [X] T010 [P] 実行中のデータの型を `src/session/types.ts` に書く。形は `data-model.md` の定義に従う: `Session`、`Candidate`、`AudioTrackInfo.index`、`AudioTrackInfo.codec`、`LoudnessState`、`Phase`、`HoldState`、`VideoData`、`SubtitleTrack`、`Storyboard`、`Notice`。状態は判別可能な union とし、ありえない組み合わせを作れないようにする
- [X] T011 [P] 画面の文と部品の名前を `src/components/messages.ts` に書く。内容は `contracts/ui-operations.md` の「5. 表示する文」に従い、すべて日本語にする(FR-041)
- [X] T012 [P] 設定の読み書きを `src/storage/settings.ts` に実装し、`tests/unit/storage/settings.test.ts` で確かめる。初期値と検証は `data-model.md` の定義に従う: `Settings.version`、`Settings.volume`、`Settings.muted`、`Settings.rate`、`Settings.captionsOn`、`Settings.captionLang`、`Settings.analyzeLoudness`、`Settings.doubleTapSeconds`。保存できない環境でも例外を出さず、その場の値で動かす(FR-035)
- [X] T013 [P] ファイルの種類の判別を `src/input/classify.ts` に実装し、`tests/unit/input/classify.test.ts` で確かめる。規則は `contracts/input-files.md` の「1. 種類の判別」に従う(FR-002)
- [X] T014 [P] テスト用メディアの生成を `tests/fixtures/generate.mjs` に書く(`pnpm fixtures`、出力は Git に含めない `tests/fixtures/generated/`)。まず、短い動画(画面と異なる縦横比のものを含む)、音声だけのファイル、再生できないファイル(ALAC の M4A と、壊れた MP4)を作る
- [X] T015 画面が読むストアを `src/session/store.ts` に作る。現在のセッション(ファイルを開いていなければ `null`)、設定、通知を持ち、`useSyncExternalStore` で読む。再生位置のように細かく変わる値は入れない(R13)(依存: T010、T012)
- [X] T016 動画データの統合を `src/metadata/video-data.ts` に実装し、`tests/unit/metadata/video-data.test.ts` で確かめる。後から追加したときの扱いは `data-model.md` の定義に従う: `VideoData.heatmap`、`VideoData.chapters`、`VideoData.fps`、`VideoData.storyboardLayouts`、`VideoData.infoOrder`、`VideoData.subtitles`、`VideoData.thumbnail`、`VideoData.storyboard`。ストーリーボードの比較と配置の反映には `data-model.md` の `Storyboard.sheets`、`Storyboard.columns`、`Storyboard.rows`、`Storyboard.frameDuration`、`Storyboard.inputOrder` を使う(`.mhtml` と後追加の `.info.json` の双方で配置を決め直せる差し込み口を用意し、配置の決定処理は T105 で接続する)。同名の字幕は `data-model.md` の `SubtitleTrack.fileName`、`SubtitleTrack.inputOrder`、`SubtitleTrack.order` に従って1件にまとめる。テストでは、A、B の順に指定して B、A の順に読み込めた場合に B が残ること(US6-8)、B だけが失敗した場合に A が残ること、置き換えても `order` が変わらないこと、拡張子や大文字と小文字の違う名前を別の字幕として扱うこと、`.info.json` を2つ続けて指定して逆の順に読み込めた場合に後から指定したほうが残ること、配置の決まらないストーリーボードどうしでは後から指定したほうを使うことも確かめる(FR-024)(依存: T010)
- [X] T017 通知を `src/session/notices.ts` と `src/components/Notices.tsx` に実装する。項目は `data-model.md` の定義に従う: `Notice.kind`、`Notice.message`、`Notice.detail`。Toast で表示し、一定時間で自動的に消す(依存: T010、T011、T015)
- [X] T018 動画データの読み込みを `src/metadata/load-data.ts` に実装する。種類ごとの読み取り処理を `src/metadata/readers.ts` の表から選び、読み取り処理そのものは US5〜US7 で表に加える。読み込みを始める前に、種類によらずすべてのファイルに、`data-model.md` の `Session.nextInputOrder` と「指定順」に従って指定順を割り当て、結果に添えて統合に渡す(字幕では `data-model.md` の `SubtitleTrack.inputOrder`、ストーリーボードでは `Storyboard.inputOrder` になる)。読み込み中の数は `data-model.md` の `Session.pendingData` と「読み込みの完了」に従って増減し、結果は指定先のセッションにだけ反映する。読み取れないファイルは名前を示して通知し、残りは使う(FR-027)。`tests/unit/metadata/load-data.test.ts` で、完了の順を変えられる仮の読み取り処理を使い、件数が各ファイルにつき1回だけ減ること、破棄したセッションと候補の結果と通知が捨てられること、候補に読み込み中だったファイルの結果が受け入れ後のセッションに反映されること、`.info.json` の完了の順が逆でも後から指定したほうが残ることを確かめる(依存: T016、T017)
- [X] T019 E2E テストの共通処理を `tests/e2e/support.ts` に書く。ファイルの指定(選択とドロップ。同じ名前のファイルを複数含められるもの)、再生状態の読み取り、操作部の表示の判定、指定した名前のファイルの読み取りだけを遅らせる仕組み(`addInitScript` で `Blob` の読み取りを差し替える)を用意する。すべてのテストで、CSP の違反、外部への通信、ファイルの指定によって生じる HTTP リクエスト、捕まえていない例外が1件でもあれば失敗にする(FR-004、`contracts/deployment.md`)(依存: T011、T014)

**Checkpoint**: 土台が揃い、ストーリーに着手できる

---

## Phase 3: User Story 1 - ローカルファイルを開いて再生する (Priority: P1) 🎯 MVP

**Goal**: 端末のファイルを指定するだけで再生が始まり、映像に重なる操作部で操作できる

**Independent Test**: 再生可能なファイルを1つ指定し、再生、画面上の操作部による操作、操作部の表示と消去を、通常表示と全画面表示の両方で確かめる

### Tests for User Story 1

- [X] T020 [P] [US1] FileId の単体テストを `tests/unit/input/file-id.test.ts` に書く。4つの条件を1つずつ変えると別のファイルになること、照合する範囲の外だけの違いは同じファイルになること、192 KiB ちょうどとその前後で読む範囲が `data-model.md` の「FileId」のとおりになること、読み取れないときに `null` になることを確かめる(FR-018)
- [X] T021 [P] [US1] 指定の扱いの単体テストを `tests/unit/input/validate-selection.test.ts` に書く。`contracts/input-files.md` の「2. 指定の扱い」の全行を対象にする
- [X] T022 [P] [US1] 状態の遷移の単体テストを `tests/unit/session/phase.test.ts` に書く。`data-model.md` の「Phase の遷移」の全経路と、許されない遷移を対象にする。末尾で `pause`、`ended` の順に届いた場合に `ended` になること、一時停止中に末尾へシークした場合に `paused` のままになることを含める
- [X] T023 [P] [US1] 再生と切り替えの E2E テストを `tests/e2e/us1-playback.spec.ts` に書く。対象は US1-1、US1-2、US1-7、US1-8、US1-11、US1-14(シークバー)、指定の扱いの通知(複数の動画、メディアなし)、対象外のファイルの無視、再生の途中のエラーで通知が出てファイルを開いていない状態に戻ること(FR-005)、全画面で途中のエラーが起きた後にボタンで全画面を終えられることとする。途中のエラーは、`<video>` に `error` イベントを送って再現する
- [X] T024 [P] [US1] 操作部の E2E テストを `tests/e2e/us1-controls.spec.ts` に書く。対象は US1-3〜US1-6、速度の一覧を開いている間は操作部が消えないこと(FR-009)、全画面のままの速度の変更(FR-040)、再生中に操作部のボタンから別のファイルを開けること(FR-001)とする
- [X] T025 [P] [US1] 引き継ぎと自動再生の拒否の E2E テストを `tests/e2e/us1-resume.spec.ts` に書く。対象は US1-9(字幕の言語を除く)、US1-10、US1-12 と、最後まで再生してからページを閉じたファイルが次は先頭から始まること、FileId の4条件を1つずつ変えると位置が使われず、照合範囲の外だけの違いでは使われること(FR-037)とする。Playwright の操作は利用者の操作とみなされ、ブラウザの設定を変えても自動再生が拒否されない(3ブラウザで実測)ため、`addInitScript` で最初の `play()` だけを `NotAllowedError` にして再現する

### Implementation for User Story 1

- [X] T026 [P] [US1] ファイルの識別子を `src/input/file-id.ts` に実装する。要素と読む範囲は `data-model.md` の定義に従う: `FileId.名前`、`FileId.大きさ`、`FileId.更新日時(ミリ秒)`、`FileId.中身の一部の SHA-256`(FR-018)
- [X] T027 [P] [US1] 指定の検証を `src/input/validate-selection.ts` に実装する。結果は「切り替え」「追加」「拒否(理由)」「無視」のいずれかで返す(FR-001)
- [X] T028 [P] [US1] IndexedDB `splayer` を開く処理を `src/storage/db.ts` に実装する。後から版を上げずに済むよう、最初の版で `loudness` と `positions` の両方のストアを作る。開けないときは例外を出さず、保存先がないものとして扱う
- [X] T029 [P] [US1] 状態の遷移を `src/session/phase.ts` に実装する。値と経路は `data-model.md` の `Session.phase` と「Phase の遷移」に従う(FR-005、FR-036、FR-042)
- [X] T030 [P] [US1] 候補のメディアの読み込みを `src/session/load-media.ts` に実装する。R6 のとおり、別の `<video>` 要素で読み込み、受け入れか拒否を返す。捨てるときは object URL と要素を解放する
- [X] T031 [P] [US1] 音量の適用を `src/playback/volume.ts` に実装する。「利用者の音量 × 補正の倍率」とミュートを要素に設定する。補正の倍率は、US2 が渡すまで 1 とする(FR-013)
- [X] T032 [P] [US1] 全画面を `src/playback/fullscreen.ts` に実装する。R10 のとおり、対象はページ全体とし、使えない環境では `webkitEnterFullscreen` を使う(FR-008)。表示状態は `fullscreenchange` に合わせ、ブラウザが先に全画面を終えても、開いているメニューや一覧には触れない
- [X] T033 [P] [US1] 操作部の表示と消去を `src/controls/auto-hide.ts` に実装する。条件は `contracts/ui-operations.md` の「4. 操作部」に従う(FR-009)
- [X] T034 [US1] 再生位置の保存を `src/storage/positions.ts` に、記録するタイミングの制御を `src/playback/position-tracker.ts` に実装する。項目と規則は `data-model.md` の定義に従う: `PositionRecord.key`、`PositionRecord.time`。位置が末尾にあるときと `preparing` の間に保存しない規則は、一時停止とページを離れるときにも守る(FR-037)(依存: T026、T028)
- [X] T035 [US1] `<video>` のイベントを状態の遷移につなぐ処理を `src/session/media-events.ts` に実装する。`pause` を受けた時点で `video.ended` なら `paused` に移さない。受け入れた後の `error` と、拒否と中断以外の `play()` の失敗は、`data-model.md` の「メディアのエラー」に従う(FR-005、FR-042)(依存: T029)
- [X] T036 [US1] 再生の開始を `src/session/start.ts` に実装する。位置、速度、音量を設定してから、初回の `play()` を1回だけ呼ぶ。拒否されたら準備済みのまま待ち、再生ボタンか再生の操作で `play()` だけを呼ぶ(R11、FR-003)(依存: T031、T034、T035)
- [X] T037 [US1] ファイルを開く手順を `src/session/open-files.ts` に実装する。判別、検証、候補の読み込みの順に進め、受け入れたらセッションを丸ごと入れ替え、拒否なら元のセッションに触れない(FR-005、FR-028)。各項目は `data-model.md` の定義に従う: `Session.file`、`Session.video`、`Session.fileId`、`Session.data`、`Candidate.file`、`Candidate.video`、`Candidate.data`、`Candidate.pendingData`、`Candidate.nextInputOrder`。候補の読み込みの途中で次の指定が来たときの扱いは `contracts/input-files.md` の「2. 指定の扱い」に、受け入れたときの引き継ぎは `data-model.md` の「Candidate」に従う(依存: T027、T030、T036)
- [X] T038 [US1] コマンドを `src/controls/commands.ts` に作る。このストーリーでは `togglePlay` `pause` `seekTo` `setRate` `setVolume` `toggleMute` `toggleCaptions` `toggleFullscreen` `exitFullscreen` を実装する。メディアを開いていないとき、再生ボタンの表示中、末尾で止まっているときの扱いと、シーク先の範囲は `contracts/ui-operations.md` の「1. コマンド」に従う。`ended` から末尾より前へのシークでは `play()` を呼んで再開する。`toggleCaptions` は設定を切り替えるだけとし、表示は US6 で加える(FR-042)(依存: T036、T032)
- [X] T039 [US1] 映像の表示領域を `src/components/VideoSurface.tsx` に実装する。セッションの `<video>` を配置し、操作部の有無で映像の位置と大きさを変えない(依存: T037)
- [X] T040 [US1] ファイル選択を `src/components/FilePicker.tsx` に、ファイルを開いていない画面を `src/components/EmptyState.tsx` に、ドラッグ&ドロップを `src/components/DropTarget.tsx` に実装する。`FilePicker.tsx` は `EmptyState.tsx` と操作部(T043)の両方から使う。選択とドロップのどちらも複数のファイルを受け付け、再生中にも別のファイルを指定できるようにする(FR-001、FR-026)(依存: T037)
- [X] T041 [US1] シークバーを `src/components/SeekBar.tsx` に自作する。クリック、タップ、ドラッグでシークし、指した位置の時刻を表示する。再生位置は React を通さず直接更新する(依存: T038)
- [X] T042 [US1] 音量とミュートの部品を `src/components/VolumeControl.tsx` に、速度の一覧を `src/components/RateMenu.tsx` に実装する。閉じたときに、開いたボタンへフォーカスを戻さない(`contracts/ui-operations.md` の「2. キー操作」)(依存: T038)
- [X] T043 [US1] 操作部を `src/components/ControlBar.tsx` に組み立てる。FR-006 の操作と、現在位置、全体の長さ、「ファイルを開く」ボタンを並べる。ボタンはマウスやタップで押してもフォーカスを移さない。ファイルを開いていない画面での表示は `contracts/ui-operations.md` の「4. 操作部」に従う(FR-001、FR-007)(依存: T040、T041、T042、T033)
- [X] T044 [US1] `src/components/StartButton.tsx`(自動再生が拒否されたときの再生ボタン)を作り、`src/components/App.tsx` にこのストーリーの部品と通知を組み込む。テスト T020〜T025 が3ブラウザで通ることを確かめる(依存: T020、T021、T022、T023、T024、T025、T039、T040、T043)

**Checkpoint**: ファイルを再生するだけのプレーヤーとして使える。US1-13(字幕付きの動画の再生中に非対応の動画を指定)は、字幕が要るため US6 で確かめる。US1-9 のうち字幕の言語の引き継ぎも US6 で、US1-14 のうち `←` は US3 で確かめる

---

## Phase 4: User Story 2 - 大きすぎる音を抑えて聴く (Priority: P2)

**Goal**: 再生前に音声全体のラウドネスを測り、-24 LUFS より大きければ最初の瞬間から下げて再生する

**Independent Test**: -24 LUFS より大きいファイルと小さいファイルを再生し、前者の出力が -24 LUFS になり、後者が元のままであることを測って確かめる

### Tests for User Story 2

- [X] T045 [P] [US2] ラウドネス用の素材を `tests/fixtures/generate.mjs` に加える。大きい音と小さい音、無音、音声なし、5.0ch と 5.1ch(どちらもチャンネルごとに異なる信号)、7.1ch の FLAC、37.8 kHz の FLAC、30分の Opus、メタデータが 22.05 kHz で復号後が 44.1 kHz になる HE-AAC(Windows の `aac_mf` で `-profile:a 4` とし、ADTS を経て M4A に入れ直す)を作る。フレームレートの確認用に、10秒の 23.976 fps の WebM、29.97 fps の MP4、標準の値にない 13 fps の MP4 も作る
- [X] T046 [US2] 音声の選択の素材を `tests/fixtures/generate.mjs` に加える。音程と大きさの異なる2音声の MP4(有効フラグは、1番目だけ、2番目だけ、映像だけ、すべて無効の4通り)と WebM、有効な AC-3 と無効な AAC の MP4 とその逆、AC-3 と AAC の MKV、H.264 の映像に AC-3 の音声だけが付いた MP4 を作る。ffmpeg では作れない「映像だけ」と「すべて無効」は、`tkhd` のフラグの最下位ビットを書き換えて作る(R5)(依存: T045)
- [X] T047 [P] [US2] 検証用の実装を `tests/unit/loudness/reference.ts` に、EBU Tech 3341 のケース 1〜6 の信号を `tests/unit/loudness/signals.ts` に書く。検証用の実装は規格を直訳し、二乗和を使い回さない(`contracts/loudness-worker.md` の「検証の基準」)
- [X] T048 [P] [US2] 計算の Rust のテストを `crates/loudness/tests/bs1770.rs` に書く。係数の表が `specs/001-local-media-player/contracts/k-weighting/coefficients.json` とビット単位で一致すること(値の読み取りには、正しく丸める `str::parse::<f64>` を使う)、11.025 kHz のブロックの開始位置、末尾の足りないブロック、2つのゲートの境界、無音で値がないことを確かめる
- [X] T049 [US2] WASM の計算のテストを `tests/unit/loudness/meter.test.ts` に書く。`contracts/loudness-worker.md` の「検証の基準」のうち、ケース 1〜6、係数の特性と規格の特性の差、周波数による差、検証用の実装との差、かたまりの大きさによる差を、FR-043 の全周波数で確かめる。周波数ごとに並行して実行し、時間がかかりすぎないようにする(依存: T047)
- [X] T050 [P] [US2] 音声の選択の単体テストを `tests/unit/loudness/select-track.test.ts` に書く。R5 の表の全規則と混在例、`nativeIndex` が番号の場合と `null` の場合、どの音声も選ばれない場合に示す形式の決め方(最初の有効な音声、なければ先頭、特定できなければ拡張子)を対象にする(FR-045)
- [X] T051 [US2] ファイルの調査の単体テストを `tests/unit/loudness/inspect.test.ts` に書く。T046 と音声なしの素材で `inspected` が `contracts/loudness-worker.md` の3通りのどれかになること、壊れたファイルの `failed` の `reason` が `AudioDecoder` の有無で `no-webcodecs` と `unsupported` に分かれること、T045 の素材で、23.976 fps と 29.97 fps が R10 の標準の値に揃い、13 fps は平均のまま返ることを確かめる(依存: T046)
- [X] T052 [P] [US2] 解析の単体テストを `tests/unit/loudness/analyze.test.ts` に書く。復号器を差し替え、メタデータではなく `AudioData` の周波数を使うこと、`AudioDecoder` がない場合、非対応のコーデック、表にない周波数、表にないチャンネル数、途中での周波数とチャンネル数の変化、復号の失敗で、`failed` の `reason` `codec` `sampleRate` `channels` が契約どおりになることを確かめる
- [X] T053 [P] [US2] 準備の手順の単体テストを `tests/unit/session/prepare.test.ts` に書く。`contracts/loudness-worker.md` の「手順」の表の、記録の照合を除く全行と、`quickstart.md` の「待機中の競合」を対象にする。次を確かめる: 解析と動画データのどちらが先に終わっても、両方の後に `play()` が1回だけ呼ばれること。`no-webcodecs`、音声なし、FR-045、オプトアウト中は待たず、`unsupported` と `failed` は動画データを待つこと。解析中のオプトアウトは補正なし、解析後の読み込み待ちでのオプトアウトは補正ありで、どちらも直ちに始まること。切り替えで解析が中止され、前のセッションの完了通知が何も変えないこと。オプトアウトの解除が現在のセッションに影響しないこと。`inspect` と `analyze` のそれぞれの途中で Worker が落ちても、補正なしで1回だけ再生が始まること。`codec` のない `unsupported` では拡張子が通知に出ること、オプトアウト中の `inspect` の失敗は `none` になること。通知の有無
- [X] T054 [US2] 補正の E2E テストを `tests/e2e/us2-loudness.spec.ts` に書く。対象は US2-1〜US2-6、US2-13(解析中。長押しは US3、読み込みだけを待つ間は US6 で加える)、US2-14、無音、音声なし、5.0ch、5.1ch、HE-AAC、補正が必要なファイルで自動再生が拒否された場合(US1-12)、最初のファイルを開く前にオプトアウトできること、設定画面を開いている間は操作部が消えないこと(FR-009)、位置が保存された未解析のファイルを解析中に閉じても次に開いたときに元の位置から始まること(FR-037)とする。位置は、オプトアウトして途中まで再生して作る。US2-13 と US2-14 には、解析に時間のかかる30分のファイルを使う。US1-12 は T025 と同じ方法で再現し、ボタンを1回押すと再解析せずに補正された音量で始まることを確かめる。出力は `createMediaElementSource` で録り、T047 の実装で測って SC-001 の範囲に入ることを確かめる(依存: T045、T047)
- [X] T055 [US2] 音声の選択の E2E テストを `tests/e2e/us2-track-selection.spec.ts` に書く。まず素の `<video>` で実際に鳴る音声を音程から調べ、R5 の表と一致することを各ブラウザで確かめる。次に、アプリが同じ音声の大きさで補正すること(US2-8、FR-010)、どの音声も再生されない素材では解析せず、オプトアウト中も FR-045 の通知が出ることを確かめる。音声なし、無音、ミュートでは FR-045 の通知が出ないことも比べる。Chrome と Edge で無音と再生されない音声を見分けるには、`webkitAudioDecodedByteCount` を使う(R5)(依存: T046)
- [X] T056 [US2] 解析できない形式の E2E テストを `tests/e2e/us2-unavailable.spec.ts` に書く。対象は US2-9、US2-12、7.1ch の FLAC でコーデックとチャンネル数が通知に出ること(FR-010)とし、通知が全画面でも見えて自動で消えること、オプトアウト中は出ないことも確かめる。再生できて解析できない形式は、試した範囲になかった(R2)。US2-9 は、埋め込んだ Worker のコードの先頭に、`AudioDecoder.isConfigSupported` が非対応を返す処理を差し込んで再現する(依存: T045)
- [X] T057 [US2] 解析機能がない場合の E2E テストを `tests/e2e/us2-unavailable.no-webcodecs.spec.ts` に書く。Worker に `AudioDecoder` がないことを確かめてから、US2-11 を確かめる(SC-011 の、読み出せない場合)。進み具合が出ないこと、オプトアウト中と音声のないファイルでは通知が出ないこと、AC-3 だけの MP4 では補正されない通知ではなく FR-045 の通知が出ることも確かめる(依存: T046)

### Implementation for User Story 2

- [X] T058 [P] [US2] 係数の表を `crates/loudness/src/coefficients.rs` に書く。先に `python specs/001-local-media-player/contracts/k-weighting/design.py --check` が通ることを確かめ、`coefficients.json` の値を変えずに写す。表にない周波数には値を返さない(FR-043)
- [X] T059 [US2] フィルター、ブロックの集計、ゲートを `crates/loudness/src/meter.rs` に実装する。`contracts/loudness-worker.md` の「計算」に従い、近似を加えない(FR-010)(依存: T058)
- [X] T060 [US2] WASM の入口を `crates/loudness/src/lib.rs` に実装し、読み込みを `src/loudness/wasm.ts` に書く。WASM は base64 で埋め込み、`fetch` を使わない(R12)。音声は WASM のメモリに直接書き、書く前に参照が有効か確かめる(依存: T059)
- [X] T061 [P] [US2] Worker とのメッセージの型を `src/loudness/protocol.ts` に書く。内容は `contracts/loudness-worker.md` の2つの表に従う
- [X] T062 [P] [US2] 再生される音声の特定を `src/loudness/select-track.ts` に実装する。規則は R5 と `contracts/loudness-worker.md` の「音声の選択」に従う。`AudioDecoder` の対応は判断に使わない。返す値は `data-model.md` の `AudioTrackInfo.index`、`AudioTrackInfo.codec` に従う(FR-010、FR-045)
- [X] T063 [P] [US2] 動画本体のフレームレートの求め方を `src/loudness/frame-rate.ts` に実装する。`computePacketStats(100)` の平均を、R10 の標準の値に揃える。結果は `data-model.md` の `Session.videoFps` になる
- [X] T064 [US2] ファイルの調査を `src/loudness/inspect.ts` に実装する。Mediabunny で音声と映像のトラック一覧・有効フラグ(`disposition.default`)およびフレームレートを調べ、`contracts/loudness-worker.md` の `inspected` を返す。WebCodecs がなくても動く(依存: T061、T062、T063)
- [X] T065 [P] [US2] チャンネルの重みを `src/loudness/channel-weights.ts` に実装する。`contracts/loudness-worker.md` の「チャンネルの重み」に従い、表にないチャンネル数には重みを返さない(並び順の前提は T054 の 5.0ch・5.1ch 素材の E2E テスト(T073)で各ブラウザの復号結果により確かめる)
- [X] T066 [US2] 解析を `src/loudness/analyze.ts` に実装する。Mediabunny で音声だけを少しずつ読み、1つの `AudioDecoder` で先頭から順に復号して計算する。ファイルや復号した音声の全体をメモリに載せず、`AudioData` は使い終わるごとに閉じる(FR-039)(依存: T060、T061、T065)
- [X] T067 [US2] 解析 Worker を `src/loudness/worker.ts` に、起動と終了を `src/loudness/client.ts` に実装する。Worker は本体に埋め込み、ファイルごとに起動して、中止するときは `terminate()` する。Worker の `error` と `messageerror` は、契約に従って `failed` にする。`inspect` に渡す `rule` と `playable` は `client.ts` が求める。`audioTracks` で選択を確認できる環境では `nativeIndex` を渡す(依存: T064、T066)
- [X] T068 [P] [US2] 補正量の計算と適用を `src/playback/gain.ts` に実装し、`src/playback/volume.ts` に渡す。`volume` を変えられない環境でだけ `GainNode` を使う(R4、FR-011)
- [X] T069 [US2] 再生の準備を `src/session/prepare.ts` に実装し、`src/session/open-files.ts` と `src/session/start.ts` から使う。再生を始める判断はここだけで行う(R14)。手順は `contracts/loudness-worker.md` の「手順」、開始の条件は `data-model.md` の「再生開始の判断」に従う。記録の照合は US4 で加える。項目と状態は `data-model.md` の定義に従う: `Session.track`、`Session.videoFps`、`Session.loudness`、`Session.pendingData`、`LoudnessState.pending`、`LoudnessState.analyzing.progress`、`LoudnessState.measured.lufs`、`LoudnessState.unmeasurable`、`LoudnessState.none`、`LoudnessState.unplayable.codec`、`LoudnessState.unavailable`、`LoudnessState.unsupported.codec`、`LoudnessState.unsupported.sampleRate`、`LoudnessState.unsupported.channels`、`LoudnessState.failed`。補正量は再生を始めた後に変えない(FR-012、FR-014、FR-015、FR-038、FR-045)(依存: T067、T068)
- [X] T070 [US2] `preparing` の間に受け付けないコマンドの扱いを `src/controls/commands.ts` に加える。`contracts/ui-operations.md` の「1. コマンド」に従い、解析が終わって動画データだけを待つ間も同じ扱いにする。無視した操作を、再生開始後に実行しない(FR-044)(依存: T069)
- [X] T071 [US2] 解析の進み具合を `src/components/AnalysisProgress.tsx` に実装し、`src/components/VideoSurface.tsx` に重ねる(FR-015)(依存: T069)
- [X] T072 [US2] 設定画面を `src/components/SettingsPanel.tsx` に作り、ラウドネスの解析のオプトアウトを置いて、`src/components/ControlBar.tsx` から開けるようにする。普通の部品として実装し、キーボードでも操作できるようにする。開いている間は操作部を消さず(FR-009)、閉じたときに開いたボタンへフォーカスを戻さない(`contracts/ui-operations.md` の「2. キー操作」)(FR-038)(依存: T069)
- [X] T073 [US2] テスト T048〜T057 が通ることを確かめる。続けて、30分の Opus のファイルが最後まで解析され、補正されて再生されることを `tests/e2e/us2-long-file.spec.ts` で3ブラウザについて確かめ、所要時間を記録する。Chrome では解析中のメモリの使用量も記録し、ファイルや復号した音声の全体(30分で約 690 MB)を載せていないことを確かめる(FR-039、SC-010)(依存: T048、T049、T050、T051、T052、T053、T054、T055、T056、T057、T070、T071、T072)
- [X] T074 [US2] 利用者に、30分の Opus のファイルを Chrome と Edge で初めて開いてもらい、待ち時間が気にならないか確かめてもらう。気になる場合は、結果が変わらない改善だけを行う。結果を `specs/001-local-media-player/quickstart.md` の「待ち時間」の表に書く(依存: T073)

**Checkpoint**: 補正された音量で聴ける。US2-7(オプトアウト中のキャッシュの利用)は US4 で、US2-10(解析中の字幕と heatmap の追加)と US2-13 の残りは US3 と US6 で確かめる

---

## Phase 5: User Story 3 - YouTube と同じ感覚で操作する (Priority: P3)

**Goal**: YouTube と同じキー、マウス、タッチの操作で動かせる

**Independent Test**: ファイルを再生した状態で FR-019 と FR-021 の表の操作を順に行い、表のとおりに動くことを確かめる

### Tests for User Story 3

- [X] T075 [P] [US3] フレーム番号を焼き込んだ動画を `tests/fixtures/generate.mjs` に加える。23.976 fps の30分の WebM、29.97 fps の MP4、60 fps の WebM、映像の開始が 12 ms ずれた MP4、途中の1フレームが5秒続く可変フレームレートの WebM とする。番号は、画面を縦に区切った白黒の帯の2進数で表す。Firefox が復号できるよう、映像の高さは 64 px 以上にする(R10)
- [X] T076 [P] [US3] キーの割り当ての単体テストを `tests/unit/controls/keyboard.test.ts` に書く。FR-019 の表の全行に加え、大文字と小文字、修飾キー、押しっぱなし、配列によらない `<` `>` `?`、Mac のチャプター移動、全画面かどうかによる `Esc` の違い、設定画面の中にフォーカスがあるときは全画面でも `Esc` を処理しないことを対象にする
- [X] T077 [P] [US3] フレーム送りの単体テストを `tests/unit/playback/frame-step.test.ts` に書く。R10 の、フレームレートの採用順、番号の求め方(`mediaTime` がフレームの開始の場合とシーク先の場合)、移動先がフレームの中央になること、一時停止したときに揃える位置、`mediaTime` と `currentTime` の差が 0.25 秒を超えるときは揃えず番号を `currentTime` から求めること、動画本体から求められない場合の移動量を確かめる
- [X] T078 [P] [US3] キー操作の E2E テストを `tests/e2e/us3-keyboard.spec.ts` に書く。対象は FR-019 の表のうちメディアキーとフレーム送りを除く全行、US3-1、US3-2、US3-5、US3-6、US3-8、US3-12、設定画面の中にフォーカスがある場合、フォーカスを失ったときの長押しの終了、長押し中に末尾へ達した場合、長押し中の `k` と `>`、長押し中に別のファイルへ切り替わった後に離しても新しい動画の速度と再生状態が変わらないこと、末尾での長押し、先頭と末尾を超えるシークが先頭と末尾で止まること、末尾で止まった後の `←`(US1-14)および `→` と `End`(末尾のままで先頭から再生されないこと)、一時停止中に末尾へ移動した後の `←` とする。解析中の `Space` の長押しが効かず、解析中に押し始めた長押しを再生開始後に離しても一時停止しないこと(US2-13)も確かめる。チャプターの移動は US5 で加える
- [X] T079 [P] [US3] 全画面と `Esc` の E2E テストを `tests/e2e/us3-escape.spec.ts` に書く。速度のメニューとキー操作の一覧のそれぞれで US3-13 を確かめる。全画面でないときは1回で閉じること、画面にキーが届く前にブラウザが全画面を終えた場合(`document.exitFullscreen()` で再現)もメニューや一覧が開いたままであることを含める。字幕のメニューは US6 で加える
- [X] T080 [US3] フレーム送りの E2E テストを `tests/e2e/us3-frame-step.spec.ts` に書く。T075 の固定フレームレートの素材(23.976 fps、29.97 fps、60 fps、開始が 12 ms ずれた MP4)で、末尾からの `,`、シークの後と一時停止の後の `,` と `.` を続けて押し、画面のスクリーンショットから番号を読んで、毎回ちょうど1フレーム動くことを確かめる(US3-7)。23.976 fps の素材では、整数の 24 fps で数えると誤差が半フレームになる 20.9 秒の付近と、終わり近くを含める。末尾で `,` を押した後は一時停止のままになること(FR-042)と、音声だけのファイルでは何も起こらないことも確かめる。1フレームが5秒続く素材では、そのフレームの途中で一時停止しても位置が戻らないことを確かめる(FR-019)。整数の `fps` を持つ `.info.json` を加えた場合は、US5 で確かめる(依存: T075)
- [X] T081 [P] [US3] マウスとタッチの E2E テストを `tests/e2e/us3-pointer.spec.ts` に書く。対象は FR-021 の表の映像の表示領域とシークバーの各行、US3-3、US3-4、US3-9〜US3-11、一時停止中の長押し、解析中のクリックと長押し(US2-13)、末尾で止まっているときと再生ボタンの表示中のダブルクリックで全画面だけが切り替わることとする。タッチは、Chrome と Edge では CDP の `Input.dispatchTouchEvent`、Firefox では合成した PointerEvent で行う

### Implementation for User Story 3

- [X] T082 [P] [US3] 長押しの2倍速を `src/controls/hold.ts` に実装する。元に戻す値と、セッションが終わったときの破棄は `data-model.md` の定義に従う: `HoldState.rate`、`HoldState.wasPaused`。2倍速は設定に保存しない。末尾に達したときの扱いは `data-model.md` の「Phase の遷移」に、末尾での長押し、解析を待つ間の長押し、長押し中のほかのコマンドの扱いは `contracts/ui-operations.md` の「1. コマンド」に従う(FR-022、FR-042、FR-044)
- [X] T083 [P] [US3] フレーム送りを `src/playback/frame-step.ts` に実装する。`requestVideoFrameCallback` で `mediaTime` を受け取り、番号の計算と、一時停止したときに揃える位置の計算を R10 に従って行う。フレームレートは `data-model.md` の `Session.videoFps`、`VideoData.fps` の順に使う
- [X] T084 [US3] 再生中から一時停止に移ったときにフレームの中央へ位置を揃える処理を `src/session/media-events.ts` に加える。長押しの終了で一時停止に戻ったときも揃え、`ended`、`Session.videoFps` がない動画、`mediaTime` と `currentTime` の差が 0.25 秒を超えるときは揃えない(`contracts/ui-operations.md` の「1. コマンド」)(依存: T082、T083)
- [X] T085 [US3] `src/controls/commands.ts` に `seekBy` `seekToFraction` `stepFrame` `stepRate` `stepVolume` `beginHold` `endHold` `showKeyHelp` を加える。`ended` での `stepFrame(-1)` は、シークによる再開を通さずに `paused` に移す(FR-042)。`chapter` は、US5 まで何もしないコマンドとして置く(依存: T082、T083)
- [X] T086 [US3] キー操作を `src/controls/keyboard.ts` に実装する。受け取り方、`Space` と `Esc` の扱い、設定画面の中の扱いは `contracts/ui-operations.md` の「2. キー操作」に従う。全画面中の `Esc` は、設定画面の中にフォーカスがあるときを除き、部品に渡さず `exitFullscreen` だけを呼ぶ(FR-019、FR-020)(依存: T085)
- [X] T087 [US3] 映像の表示領域の操作を `src/controls/pointer.ts` に実装し、`src/components/VideoSurface.tsx` に取り付ける。規則は `contracts/ui-operations.md` の「3. 映像の表示領域の操作」に従う(FR-021)(依存: T085)
- [X] T088 [US3] メディアキーを `src/playback/media-session.ts` に実装する。`stop` は一時停止とする(R10)(依存: T085)
- [X] T089 [US3] キー操作の一覧を `src/components/KeyHelpDialog.tsx` に実装する。内容は T086 の割り当ての表から作り、二重に書かない。閉じたときにボタンへフォーカスを戻さない(`contracts/ui-operations.md` の「2. キー操作」)(依存: T086)
- [X] T090 [P] [US3] ダブルタップで移動する秒数の設定を `src/components/SettingsPanel.tsx` に加える。範囲は `data-model.md` の `Settings.doubleTapSeconds` に従い、マウスとタッチで1秒ずつ増減できるようにする(1秒のときは減らすボタンを無効にする)(FR-030)
- [X] T091 [US3] キー操作、メディアキー、キー操作の一覧を `src/components/App.tsx` に組み込み、テスト T076〜T081 が3ブラウザで通ることを確かめる(依存: T076、T077、T078、T079、T080、T081、T084、T087、T088、T089、T090)
- [X] T092 [US3] Windows の Chrome と Edge でメディアキーが効く条件を確かめ、使えない操作と理由を `specs/001-local-media-player/contracts/ui-operations.md` の「6. ブラウザの制約による例外」に確定させる(FR-034、SC-004)(依存: T091)

**Checkpoint**: 画面の操作部に触れずに、YouTube と同じ操作で使える

---

## Phase 6: User Story 4 - 一度解析したファイルをすぐに聴く (Priority: P4)

**Goal**: 解析したことのあるファイルは、解析を待たずに補正された音量で始まる

**Independent Test**: 1つのファイルを解析が終わるまで開き、splayer を閉じて開き直した後に同じファイルを指定し、解析されずに補正された音量で再生されることを確かめる

### Tests for User Story 4

- [X] T093 [P] [US4] 記録の検証の単体テストを `tests/unit/storage/loudness-cache.test.ts` に書く。キーの3要素のどれかが違う記録、欠けた記録、有限数でない値を使わないこと、`null` の記録を再利用することを確かめる
- [X] T094 [P] [US4] 記録を使う手順の単体テストを `tests/unit/session/prepare-cache.test.ts` に書く。`contracts/loudness-worker.md` の「手順」の表のうち記録がある行を対象にし、`AudioDecoder` の有無、オプトアウト、読み出しの失敗、保存の失敗を組み合わせる。記録があれば `analyze` を送らず動画データも待たないこと、`track` が `null` なら別の音声の記録があっても使わないことを確かめる
- [X] T095 [P] [US4] キャッシュの E2E テストを `tests/e2e/us4-cache.spec.ts` に書く。対象は US4-1〜US4-4、US2-7、保存と読み出しの失敗(解析が有効な場合とオプトアウト中)、FileId の4条件を1つずつ変えると解析結果も位置も使われず、照合範囲の外だけの違いでは両方が使われること(FR-018)、別の音声の結果と古い計算方法の結果を使わないこと、記録のキーの音声が実際に鳴る音声と一致すること、キャッシュを使ったときも出力が SC-001 の範囲に入ることとする
- [X] T096 [P] [US4] 解析機能がない場合のキャッシュの E2E テストを `tests/e2e/us4-cache.no-webcodecs.spec.ts` に書く。同じテストの中で解析機能が有効な Firefox を起動して記録を作り、`storageState({ indexedDB: true })` で引き継ぐ。再解析も通知もなく、最初から補正された音量で始まることを確かめる(SC-011 の、読み出せる場合。US4-1)。手順は `quickstart.md` の「Firefox でのキャッシュの確認」に従う

### Implementation for User Story 4

- [X] T097 [P] [US4] 解析結果の保存と検証を `src/storage/loudness-cache.ts` に、計算方法の版番号を `src/loudness/algorithm.ts` に実装する。項目とキーの構成要素(`trackKey`、`algorithm`)は `data-model.md` の定義に従う: `LoudnessRecord.key`、`LoudnessRecord.lufs`。版番号の近くに、計算か係数を変えたら増やすことを書く(FR-016、FR-017)
- [X] T098 [US4] `src/session/prepare.ts` で、WebCodecs や解析の設定を調べる前に記録を照合し、最後まで終わった結果だけを保存する。オプトアウト中の読み出しの失敗は通知しない。テスト T093〜T096 がすべての project で通ることを確かめる(SC-002、SC-011)(依存: T093、T094、T095、T096、T097)

**Checkpoint**: 同じファイルを開き直すと、待たずに補正された音量で始まる

---

## Phase 7: User Story 5 - 見たい場所を見つけて移動する (Priority: P5)

**Goal**: heatmap、チャプター、ストーリーボードを頼りに、見たい場所へ移動できる

**Independent Test**: heatmap とチャプターを含む `.info.json` とメディアファイルを指定し、グラフと区切りの位置がデータの時刻と一致することを確かめる

### Tests for User Story 5

- [X] T099 [P] [US5] `.info.json` と `.mhtml` の見本を `tests/fixtures/ytdlp/` に手で書く。FR-025 で表示しない項目、`null` の項目、不正な区間、ストーリーボードの間隔になった `fps`、整数の `fps`、各場面を色で見分けられる画像を含める。YouTube から取得したものは入れない
- [X] T100 [US5] `.info.json` の読み取りの単体テストを `tests/unit/metadata/info-json.test.ts` に書く。`contracts/input-files.md` の「3. `.info.json`」を対象にする(依存: T099)
- [X] T101 [US5] ストーリーボードの単体テストを `tests/unit/metadata/storyboard.test.ts` に書く。`contracts/input-files.md` の「5. ストーリーボード」の、配置の決め方の全段階、複数ある場合の選び方、時刻から場面を求める計算、手順7の「読み取れない条件」の全部を対象にする。画像の復号は差し替える(依存: T099)
- [X] T102 [US5] 移動の E2E テストを `tests/e2e/us5-navigation.spec.ts` に書く。対象は US5-1〜US5-6、操作部に現在のチャプター名が表示され再生やシークに合わせて更新されること(FR-024)、チャプターを移動するキー(開始から3秒未満と3秒以上での前への移動を含む)、末尾で止まった後のチャプターの移動で再生が再開すること、チャプターの一覧を開いている間は操作部が消えないこと(FR-009)、全画面でチャプターの一覧を開いたときの `Esc` が1回目は全画面だけを終え、2回目で一覧を閉じること(FR-019)、メディアの長さを超えるデータ、`.info.json` を後から加えたときのストーリーボード、整数の `fps` を加えてもフレーム送りが変わらないこと(R10)とする(依存: T099)

### Implementation for User Story 5

- [X] T103 [P] [US5] `.info.json` の読み取りを `src/metadata/info-json.ts` に実装し、使わない項目は読み捨てる(FR-025)。検証は `data-model.md` の定義に従う: `VideoData.heatmap`、`VideoData.chapters`、`VideoData.fps`、`VideoData.storyboardLayouts`
- [X] T104 [P] [US5] ストーリーボードの読み取り、`.info.json` の `VideoData.storyboardLayouts` と `Storyboard.sheets` の URL から配置を決め直す処理、および時刻から場面を求める計算を `src/metadata/storyboard.ts` に実装する。項目は `data-model.md` の定義に従う: `Storyboard.sheets`、`Storyboard.columns`、`Storyboard.rows`、`Storyboard.frameDuration`(`Storyboard.inputOrder` は T018 で添える)(FR-031)
- [X] T105 [US5] T103 と T104 の読み取りを `src/metadata/readers.ts` に加え、`src/metadata/video-data.ts` に T104 の配置決定処理を接続する。`.mhtml` の後に `.info.json` を追加したとき `Storyboard.columns`、`Storyboard.rows`、`Storyboard.frameDuration` が決め直されることを `tests/unit/metadata/video-data.test.ts` でも確かめる(FR-023、FR-031)(依存: T103、T104)
- [X] T106 [US5] `src/controls/commands.ts` の `chapter(±1)` を実装する。移動先は `contracts/ui-operations.md` の「1. コマンド」に従う。キーの割り当ては US3 にある(依存: T103)
- [X] T107 [P] [US5] heatmap のグラフを `src/components/Heatmap.tsx` に実装する。横位置はシークバーと同じ「時刻 ÷ 全体の長さ」とする(FR-024)
- [X] T108 [US5] シークバーを指した位置の表示を `src/components/SeekPreview.tsx` に実装する。時刻とチャプター名を先に出し、画像は用意できたときに加える(FR-031)(依存: T104)
- [X] T109 [US5] チャプターの一覧を `src/components/ChapterMenu.tsx` に実装する。開いている間は操作部を消さず(FR-009)、閉じたときに開いたボタンへフォーカスを戻さない(`contracts/ui-operations.md` の「2. キー操作」)(依存: T106)
- [X] T110 [US5] `src/components/SeekBar.tsx` に heatmap、チャプターの区切り、T108 の表示を、`src/components/ControlBar.tsx` に現在のチャプター名と一覧を組み込み、テスト T100〜T102 が3ブラウザで通ることを確かめる(SC-006)(依存: T100、T101、T102、T105、T107、T108、T109)

**Checkpoint**: 山や区切りを目印に、目的の場面へ移動できる

---

## Phase 8: User Story 6 - 字幕を表示する (Priority: P6)

**Goal**: yt-dlp で取得した字幕を、言語を選んで映像に重ねて表示する

**Independent Test**: 複数の言語の字幕ファイルを指定し、表示の切り替え、言語の切り替え、表示の時刻を確かめる

### Tests for User Story 6

- [X] T111 [P] [US6] 字幕の見本を `tests/fixtures/ytdlp/subtitles/` に手で書く。同じ内容を7形式で用意し、二重の実体参照、追記、改行だけの追記、色と位置の指定、重なる表示時刻を含める。言語の判定のため、`-orig` と、`contracts/input-files.md` の「言語」の表にある名前のものも作る。同名の字幕の確認のため、同じ時刻で文だけが違う版と、読み取れない版も用意する
- [X] T112 [US6] 字幕の読み取りの単体テストを `tests/unit/metadata/subtitles/parse.test.ts` に書く(`jsdom` 環境)。`contracts/input-files.md` の「4. 字幕」の「検証の基準」、「読み取れない条件」の全形式、キューが0件のファイルを読み取れたものとして扱うこと、言語の決め方(表の全行と、`vtt` の `Language:` と `ttml` の `xml:lang` による補完)を対象にする(依存: T111)
- [X] T113 [P] [US6] 表示する字幕の決定の単体テストを `tests/unit/metadata/subtitles/select.test.ts` に書く。`data-model.md` の「表示する字幕の決め方」の4段階、一時表示で希望言語が変わらないこと、同名の置き換えで選択と一時表示の対象が変わらないことを確かめる
- [X] T114 [US6] 字幕の E2E テストを `tests/e2e/us6-captions.spec.ts` に書く。対象は US6-1〜US6-6、字幕のメニューを開いている間は操作部が消えないこと(FR-009)、全画面のままの字幕の変更(FR-040)、全画面で字幕のメニューを開いたときの `Esc`(US3-13)、閉じて開き直した後も選んだ言語が引き継がれること(US1-9)、時刻のずれが一時表示も含めて 0.5 秒以内であること(SC-008)、一覧の「オフ」、同じ言語の字幕の見分け、「言語不明」を選んでも希望言語が変わらないこととする(依存: T111)
- [X] T115 [US6] 同名の字幕の E2E テストを `tests/e2e/us6-same-name.spec.ts` に書く。対象は US6-7、US6-8、修正版が読み取れない場合に通知が出て元の字幕と選択が残ること(FR-027)、字幕がオフのときに追加してもオフのままになること、一時停止中でも読み込めた時点で現在位置の文に変わることとする。読み込みの順は T019 の仕組みで入れ替える(依存: T111)
- [X] T116 [US6] ほかのストーリーと組み合わせた E2E テストを `tests/e2e/us6-combined.spec.ts` に書く。対象は US1-13、US2-10、読み取れない字幕を解析中に加えた場合、US2-13 のうち解析が終わって字幕の読み込みだけを待っている間とする。`quickstart.md` の「待機中の競合」のとおり、解析と読み込みのどちらが先でも1回だけ再生が始まること、読み込み待ちの間のオプトアウトで補正されて直ちに始まること、切り替えた後に古い字幕の読み込みが終わっても新しい動画が変わらないことも確かめる(FR-014、FR-038、FR-044)(依存: T111)

### Implementation for User Story 6

- [X] T117 [P] [US6] `vtt` と `srt` の読み取りを `src/metadata/subtitles/vtt.ts` と `src/metadata/subtitles/srt.ts` に実装する
- [X] T118 [P] [US6] `ttml` の読み取りを `src/metadata/subtitles/ttml.ts` に実装する
- [X] T119 [P] [US6] `srv1` `srv2` `srv3` `json3` の読み取りを `src/metadata/subtitles/timedtext.ts` に実装する。追記の扱いは1か所にまとめる
- [X] T120 [P] [US6] ファイル名とファイルの中身から言語を求める処理を `src/metadata/subtitles/language.ts` に実装する。規則は `contracts/input-files.md` の「言語」に従う
- [X] T121 [US6] 形式ごとの読み取りを `src/metadata/subtitles/index.ts` でまとめ、`src/metadata/readers.ts` に加える。返す項目は `data-model.md` の定義に従う: `SubtitleTrack.fileName`、`SubtitleTrack.lang`、`SubtitleTrack.cues`(`inputOrder` は T018 で添え、`order` は T016 の統合で割り当てて維持する)(FR-023)(依存: T117、T118、T119、T120)
- [X] T122 [P] [US6] 表示する字幕の決定を `src/metadata/subtitles/select.ts` に実装する。第1段階は `data-model.md` の `Session.selectedSubtitle` を使う。希望言語は `data-model.md` の `Settings.captionLang` に従い、利用者が選んだときだけ変える(FR-035)
- [X] T123 [US6] 字幕の時刻の管理を `src/playback/captions.ts` に実装する。R9 のとおり `TextTrack` に登録し、iPhone の全画面でだけブラウザに描かせる。表示中の字幕が同名の版に置き換わったら、古いキューを取り除き、次の `cuechange` を待たずに現在位置の文に更新する(FR-024)(依存: T122)
- [X] T124 [US6] `src/controls/commands.ts` に `selectCaptions` を加え、`toggleCaptions` を実際の表示につなげる。`selectCaptions` は、選んだ字幕を `data-model.md` の `Session.selectedSubtitle` に記録する。設定の変え方は `contracts/ui-operations.md` の「字幕の一覧」に従う(依存: T123)
- [X] T125 [US6] 字幕の表示を `src/components/CaptionsOverlay.tsx` に実装し、`src/components/VideoSurface.tsx` に重ねる。操作部が出ている間は、その高さのぶん上に動かす(FR-029)(依存: T123)
- [X] T126 [US6] 字幕の一覧を `src/components/CaptionsMenu.tsx` に実装し、`src/components/ControlBar.tsx` に組み込む。並びと表示名は `contracts/ui-operations.md` の「字幕の一覧」に従い、言語が分からない字幕は「言語不明」と示す。開いている間は操作部を消さず(FR-009)、閉じたときに開いたボタンへフォーカスを戻さない(`contracts/ui-operations.md` の「2. キー操作」)(依存: T124)
- [X] T127 [US6] `tests/unit/metadata/subtitles/` の単体テストと、`tests/e2e/us6-captions.spec.ts`、`tests/e2e/us6-same-name.spec.ts`、`tests/e2e/us6-combined.spec.ts` が3ブラウザで通ることを確かめる(依存: T112、T113、T114、T115、T116、T121、T125、T126)

**Checkpoint**: 7形式の字幕を表示でき、言語の選択が次の動画に引き継がれる

---

## Phase 9: User Story 7 - サムネイルを表示する (Priority: P7)

**Goal**: 映像のない間、サムネイルを表示する

**Independent Test**: サムネイルと `.info.json` を指定し、FR-024 のとおりにサムネイルが表示され、FR-025 のとおりに詳細情報が表示されないことを確かめる

### Tests for User Story 7

- [X] T128 [P] [US7] サムネイルの E2E テストを `tests/e2e/us7-thumbnail.spec.ts` に書き、見本の画像(`jpg`、`webp`、`png`、大きさの異なるもの)を `tests/fixtures/ytdlp/thumbnails/` に置く。対象は US7-1、US7-2、解像度の高いほうを使うこと、壊れた画像の通知とする

### Implementation for User Story 7

- [X] T129 [P] [US7] サムネイルの読み取りを `src/metadata/thumbnail.ts` に実装し、`src/metadata/readers.ts` に加える。規則は `contracts/input-files.md` の「6. サムネイル」と `data-model.md` の `VideoData.thumbnail` に従う(FR-023)
- [X] T130 [US7] サムネイルの表示を `src/components/Thumbnail.tsx` に実装し、解析を待つ間と音声ファイルの再生中に `src/components/VideoSurface.tsx` に表示する(FR-024)。テスト T128 が3ブラウザで通ることを確かめる(依存: T128、T129)

**Checkpoint**: すべてのユーザーストーリーが動く

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: 複数のストーリーにまたがる確認と、配信の準備

- [X] T131 [P] 切断後の動作の E2E テストを `tests/e2e/offline.spec.ts` に書いて通す。開いた後に通信を切り、解析、中止、再解析、シーク、各データの追加、同じファイルの再指定ができることを確かめる(SC-005)
- [X] T132 [P] 配信物のライセンス表記を確かめる。Vite が出力する一覧に Mediabunny(MPL-2.0)、React、Base UI などが含まれることを見て、一覧に載らない Rust のクレートの分を `public/licenses-wasm.txt` に書く
- [X] T133 `pnpm build` の React Compiler の診断を見て、`src/components/`(`ui/` を除く)に最適化の見送りがあれば直す
- [X] T134 `pnpm check`、`pnpm test`、`pnpm test:e2e` を全 project で実行し、`specs/001-local-media-player/quickstart.md` の「自動テスト」の表の全行が確かめられていることを照らし合わせる。足りない行があればテストを加える(SC-007、SC-009、FR-033)(依存: T131、T133)
- [X] T135 [P] EBU Tech 3341 のケース 7 と 8 を、配布されている音声で手動で確かめる。音声はリポジトリに入れず、結果を `specs/001-local-media-player/contracts/loudness-worker.md` の「検証の基準」に書く
- [X] T136 yt-dlp で取得した実際のデータを使い、`specs/001-local-media-player/quickstart.md` の「実際のデータ」の5項目を Chrome、Edge、通常版の Firefox で確かめる(依存: T134)
- [X] T137 利用者に、30分の Opus のファイルの4通りの待ち時間を評価してもらい、`specs/001-local-media-player/quickstart.md` の「待ち時間」の表を埋める(SC-002、SC-010)(依存: T134)
- [X] T138 利用者に、`specs/001-local-media-player/quickstart.md` の「自動化できない操作」(メディアキー、タッチ、全画面での実際の `Esc`、開いた直後のドロップ)を試してもらう(SC-003、SC-004、US3-13)。使えない操作は `specs/001-local-media-player/contracts/ui-operations.md` の「6. ブラウザの制約による例外」に理由を書く(依存: T134)
- [X] T139 配信の準備をする。`cloudflare.config.ts` の `compatibilityDate` を配信する日付にし、`specs/001-local-media-player/quickstart.md` の「配信の確認」を行う。`dist/` にテスト用メディアやブラウザの保存状態がないことも見る。実際の配信は、利用者の指示と `cf auth login` を待って行い、配信後に応答ヘッダーが `public/_headers` のとおりか確かめる(依存: T132、T134、T135、T136、T137、T138)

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
                              │        └─▶ US3(秒数の設定、フレームレート、解析中の操作)
                              ├─▶ US3
                              ├─▶ US5
                              ├─▶ US6
                              └─▶ US7
```

| ストーリー | 前提 | 理由 |
|------------|------|------|
| US2 | US1 | 再生の開始と音量の適用に加える |
| US3 | US1 | コマンドに加える。T090 は、US2 の設定画面(T072)が要る。US3 を先に進めるなら T072 の枠を先に作る。`Session.videoFps` は US2 の T069 が設定し、それまでは `null` のままで、`,` と `.` は 1/30 秒動く。そのため T080 と、T078 と T081 の解析中の操作は、US2 の後に確かめる |
| US4 | US2 | 保存するのは US2 の解析結果 |
| US5 | US1 | チャプターを移動するキー、一覧を開いたときの `Esc`、整数の `fps` を加えたフレーム送りの確認だけは、US3 が要る |
| US6 | US1 | `c` キーと `Esc` の確認は US3、T116 は US2 と US5 も要る |
| US7 | US1 | 解析を待つ間の表示は US2 が、詳細情報を表示しないことの確認は US5 の T103 があるときに確かめる |

### ストーリーをまたいで確かめるシナリオ

受け入れを判定できるのは、右の列のタスクが終わった時点である(`plan.md` の「ストーリーをまたぐ受け入れ条件」)。

| シナリオ | 確かめるタスク |
|----------|----------------|
| US1-9(字幕の言語) | T114 |
| US1-13 | T116 |
| US1-14(`←`) | T078 |
| US2-7 | T095 |
| US2-10 | T116 |
| US2-13 | 解析中は T054、長押しは T078 と T081、読み込みだけを待つ間は T116 |
| US3-13(字幕のメニュー) | T114。実機の `Esc` は T138 |
| SC-011 | 読み出せない場合は T057、読み出せる場合は T096 |

### Within Each User Story

- テストを先に書き、失敗することを確かめる
- 画面に依存しない処理(`src/input/` `src/metadata/` `src/loudness/`)、セッションとコマンド、部品の順に進める
- ストーリーの最後のタスクでテストをすべて通してから、次へ進む

### 同じファイルを変えるタスク

次のファイルは、複数のストーリーが変える。ストーリーを並行して進めるときは、変更を順に取り込む。

| ファイル | タスク |
|----------|--------|
| `src/controls/commands.ts` | T038、T070、T085、T106、T124 |
| `src/components/App.tsx` | T009、T044、T091 |
| `src/components/VideoSurface.tsx` | T039、T071、T087、T125、T130 |
| `src/components/ControlBar.tsx` | T043、T072、T110、T126 |
| `src/components/SeekBar.tsx` | T041、T110 |
| `src/components/SettingsPanel.tsx` | T072、T090 |
| `src/playback/volume.ts` | T031、T068 |
| `src/session/open-files.ts` | T037、T069 |
| `src/session/start.ts` | T036、T069 |
| `src/session/media-events.ts` | T035、T084 |
| `src/session/prepare.ts` | T069、T098 |
| `src/metadata/readers.ts` | T018、T105、T121、T129 |
| `src/metadata/video-data.ts` | T016、T105 |
| `tests/fixtures/generate.mjs` | T014、T045、T046、T075 |

---

## Parallel Example

下は `[P]` のタスクの例。`[P]` がなくても、依存するタスクが終わっていて触るファイルが違えば、並行して進められる。

```text
# Phase 2: 互いに独立した土台
T010 src/session/types.ts / T011 src/components/messages.ts / T012 src/storage/settings.ts
T013 src/input/classify.ts / T014 tests/fixtures/generate.mjs

# US1: テスト6件(T020〜T025)の後、画面に依存しない処理
T026 file-id.ts / T027 validate-selection.ts / T028 db.ts / T029 phase.ts
T030 load-media.ts / T031 volume.ts / T032 fullscreen.ts / T033 auto-hide.ts

# US2: Rust の計算と TypeScript の周辺
T058 → T059 → T060(crates/loudness)
T061 protocol.ts / T062 select-track.ts / T063 frame-rate.ts / T068 gain.ts

# US3
T076 keyboard.test.ts / T077 frame-step.test.ts / T078 us3-keyboard.spec.ts / T079 us3-escape.spec.ts / T081 us3-pointer.spec.ts
T082 hold.ts / T083 frame-step.ts / T090 SettingsPanel.tsx

# US4
T093 loudness-cache.test.ts / T094 prepare-cache.test.ts / T095 us4-cache.spec.ts / T096 us4-cache.no-webcodecs.spec.ts / T097 loudness-cache.ts

# US5
T103 info-json.ts / T104 storyboard.ts / T107 Heatmap.tsx

# US6
T117 vtt.ts と srt.ts / T118 ttml.ts / T119 timedtext.ts / T120 language.ts / T122 select.ts

# US7
T128 us7-thumbnail.spec.ts / T129 thumbnail.ts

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
2. US2: 補正が入る。T074 で待ち時間を利用者に確かめてもらい、結果によって先に改善する
3. US3: YouTube と同じ操作
4. US4: 開き直したときに待たない
5. US5、US6、US7: yt-dlp のデータを使う

各段階で、それまでのストーリーの E2E テストが通り続けることを確かめる。

---

## Notes

- 利用者の確認が要るのは T074、T137、T138 と、T139 の実際の配信。ほかは自動テストか、作業者の手動の確認で
  完了を判断できる
- テスト対象でない環境(Mac、iPhone、iPad、Android、WebKit2GTK)向けの処理は、機能の有無で分けて T032、T067、
  T068、T123 などに含める。動作の確認はしない(FR-033、FR-034)
- 操作部は独自に作り、ブラウザの標準の操作部は使わない。FR-032 はどちらも認めている

---

## Phase 11: Convergence

- [X] T140 再生開始を待つ間(`preparing`)も、シークバーを指した位置の時刻、チャプター名、画像を `src/components/SeekBar.tsx` で表示する。シークは無視したままにし、待っている間に始めたドラッグを再生開始後のシークにしない。ファイルを開いていないときは今のまま無効にする。解析中に指すと表示が出ること、クリックとドラッグでは位置が変わらないことを `tests/e2e/us5-navigation.spec.ts` で3ブラウザについて確かめる per FR-044、FR-021 (partial)
- [X] T141 動画の末尾にいるとき、終わりの時刻が動画の長さと同じかそれより後のチャプターの名前を、操作部に出し続ける(`src/components/hooks.ts` の `useCurrentChapter`)。今は末尾で止まると名前が消える。チャプターの一覧の印も同じ判定に従う。末尾で止まった後も最後のチャプター名が出ることを `tests/e2e/us5-navigation.spec.ts` で確かめる per FR-024 (partial)
- [X] T142 開いていた一覧が無効になったら、閉じた状態に戻す(`src/components/ControlMenu.tsx`)。今は、チャプターの一覧を開いたまま別の動画に切り替え、後から `.info.json` を加えると、操作していないのに一覧が開き、操作部も消えなくなる。この手順で一覧が開かないことを `tests/e2e/us5-navigation.spec.ts` で確かめる per FR-009 (partial)
- [X] T143 通知の部品を `contracts/ui-operations.md` の「見た目」と揃える。`src/components/Notices.tsx` は Base UI の Toast を直接使い、`src/components/ui/toast.tsx` はどこからも使われていない。生成した部品を使うか、使わない部品を消して契約の表を実装に合わせる per plan: shadcn/ui の部品 (contradicts)

## Phase 12: Convergence

- [X] T144 別のメディアを開くとき、`src/session/load-media.ts` で `loadedmetadata` から3秒経っただけで全ブラウザの候補を受け入れる処理を改める。再生前に `loadeddata` が届かない環境にだけ代替処理を使う。通常の環境で3秒を過ぎてから `error` が届いても、元の再生と字幕または解析が続くこと、遅れて `loadeddata` が届けばその時点で切り替わることをテストする per FR-005、US1-7、US2-14、T030 (partial)
- [X] T145 単体の音声ファイルの再生可否を `src/loudness/playable.ts`、`src/loudness/inspect.ts`、`src/loudness/select-track.ts` で判定するとき、Matroska、WebM、Ogg での対応だけから「音声が再生されない」と決めない。単体の MP3 や FLAC だけに対応する場合をテストし、再生される音声の記録を照合し、必要なら解析することを確かめる。映像だけが再生される動画の扱いは保つ per FR-010、FR-017、FR-045、T062 (partial)
- [X] T146 待機中に始めたタップを `src/controls/pointer.ts` でダブルタップのシークに使わない。操作部の表示切り替えは保ち、同じセッションでシークを受け付ける間に始めた2回だけを組み合わせる。解析中や追加データの読み込み待ちに2回目を押し、再生開始後に離しても位置が飛ばないことを `tests/e2e/us3-pointer.spec.ts` で確かめる per FR-044、US2-13、T087 (partial)
- [X] T147 末尾や自動再生拒否時のクリックを `src/controls/pointer.ts` で300 ms 待って処理するとき、クリックしたセッションが終了していれば破棄する。待機中に別のファイルに切り替えたとき、新しいファイルの再生が止まらず、拒否された再生も勝手に始まらないことをテストする per FR-003、US1-7、T087 (partial)
- [X] T148 長押しを始めた操作だけがその倍速を終了できるよう、`src/controls/hold.ts` と `src/controls/commands.ts` で長押しとセッションの対応を確かめてから `endHold` を呼ぶ。`Space` の長押し中に別の動画に切り替え、新しい動画をマウスで長押ししてから古い `Space` を離しても、マウスを離すまで2倍速が続くことをテストする per FR-022、T078、T082 (partial)
- [X] T149 複数のファイルを読み取れない場合に、`src/components/Notices.tsx` で表示上限を超えた通知が隠れたまま時間切れにならないようにする。6件以上を同時に読み取れない場合も、すべてのファイル名を確認でき、再生が続き、通知が自動で消えることを E2E テストで確かめる per FR-027、T017、T018 (partial)
- [X] T150 標準の全画面 API がない環境で `src/playback/fullscreen.ts` が未定義の `document.fullscreenElement` を全画面と判定しないようにする。`document.exitFullscreen` がなくても例外を出さず、`webkitEnterFullscreen` だけを持つ動画で全画面に入れることをテストする per FR-008、FR-033、T032 (partial)
- [X] T151 音量スライダーをドラッグしている間も `src/components/VolumeControl.tsx` で操作部の表示を保つ。押したまま3秒以上動かさなくても消えず、指やボタンを離したときと操作を取り消したときに自動で消える動作が戻ることを `tests/e2e/us1-controls.spec.ts` で確かめる per FR-009、T033 (partial)
- [X] T152 シーク後に `src/components/SeekBar.tsx` の `dragTarget` が古い `SessionContext` とその動画要素やファイルを保持し続けないようにする。ドラッグの終了、取り消し、セッションの終了で参照を解放するか、`src/controls/commands.ts` から識別子だけを渡す。待機中や切り替え前に始めたドラッグが新たなシークにならないことも確かめる per plan: Storage、T037、T140 (contradicts)
- [X] T153 `tests/e2e/support.ts` の CSP 違反、外部通信、ファイル指定後の HTTP リクエスト、未捕捉例外の検査を `us1-controls.spec.ts` と `us4-cache.no-webcodecs.spec.ts` が別途作る全ページにも適用する。`/favicon.svg` の除外は同一オリジンに限り、追加ページでの違反もテストの失敗になることを確かめる per T019、FR-004 (partial)
- [X] T154 `tests/e2e/us2-loudness.spec.ts` の解析進捗の文と `tests/e2e/us3-keyboard.spec.ts` の10秒移動の説明を `src/components/messages.ts` から読む。進捗が割合で表示されることも引き続き検査する per T011、tasks.md 共通の決まり (partial)

## Phase 13: Convergence

- [X] T155 通知の「閉じる」ボタンを `src/components/Notices.tsx` でマウスやタップで押しても、フォーカスを移さないようにする。今は押した時点でフォーカスが移り、Chrome ではボタンの外に出してから離すと、次の `Space` が再生を切り替えずに通知を閉じる。この手順で `Space` が再生を切り替えること、クリックで通知が閉じること、`Tab` キーで選べば `Space` で閉じられることを `tests/e2e/us3-keyboard.spec.ts` で確かめる per FR-020、contracts/ui-operations.md の「2. キー操作」 (partial)
- [X] T156 `tests/e2e/us3-keyboard.spec.ts` の「12秒」と `tests/e2e/us3-pointer.spec.ts` の「1秒」「30秒」を、`src/components/messages.ts` の `formatSeconds` から読む per T011、tasks.md 共通の決まり (partial)

## Phase 14: Convergence

- [X] T157 映像の表示領域をクリックした直後に押し続けて2倍速にしたとき、離しても全画面を切り替えないようにする(`src/controls/pointer.ts` の `dblclick`)。今は、2回目を長押しにしても、離したときにブラウザが `dblclick` を送り、全画面が切り替わる。2回目が長押しなら2倍速が終わるだけで、全画面の状態が変わらないこと、短い2回のダブルクリックでは今までどおり切り替わることを `tests/e2e/us3-pointer.spec.ts` で3ブラウザについて確かめる(2回目の `mouse.down` と `mouse.up` には `clickCount: 2` を渡す) per FR-022、contracts/ui-operations.md の「3. 映像の表示領域の操作」 (partial)
- [X] T158 映像の表示領域で、左ボタンを離した時点で必ず押下を終えるようにする(`src/controls/pointer.ts`)。今は、左ボタンを押したまま右ボタンも押し、左、右の順に離すと、左を離したことは `pointermove` で届き、最後の `pointerup` は `button` が 2 なので無視される。そのため、長押しの2倍速が離した後も続き、500 ms 未満で離したときは、どのボタンも押していないのに後から2倍速が始まる。どちらの場合も離した後に2倍速にならないことを `tests/e2e/us3-pointer.spec.ts` で3ブラウザについて確かめる per FR-021、FR-022、US3-3 (partial)
- [X] T159 `tests/e2e/us6-captions.spec.ts` の「日本語(動画.ja.srt)」と「日本語(動画.ja.ttml)」を、`src/components/messages.ts` の `formatSameName` から読む per T011、tasks.md 共通の決まり (partial)

## Phase 15: Convergence

- [X] T160 24ビットの PCM(`pcm-s24`)の音声を解析しても、Chrome と Edge のタブが落ちないようにする(`src/loudness/analyze.ts`)。今は、24ビットの WAV や、24ビットの PCM を持つ MKV と MOV を開くと、復号した `AudioData` の `copyTo` でタブごと落ち、再生もできない(Chrome 159、Edge 159 で実測。解析をオプトアウトすれば再生でき、32ビットの PCM と24ビットの FLAC では落ちない)。例えば、値を変えずに32ビットに広げ、`pcm-s32` として `AudioDecoder` に渡す。`tests/fixtures/generate.mjs` に24ビットの WAV を加え、補正して再生が始まり、解析結果が同じ音の16ビットの WAV と一致することを `tests/e2e/us2-loudness.spec.ts` で3ブラウザについて確かめる。避けた理由を `research.md` の R2 に書く per FR-010、FR-039、US1-1、SC-009 (partial)
- [X] T161 Firefox で Vorbis の音声を解析できるようにする(`src/loudness/analyze.ts` の `Measurement.add`)。今は、Firefox が最初に長さ0の `AudioData` を返し、`copyTo` が `RangeError` を投げるため、Vorbis のファイルがすべて「音量を解析できなかったため、補正せずに再生します」になる(Firefox 162 で実測)。長さ0の `AudioData` は計算に渡さずに閉じる。長さ0の音声が混ざっても結果が変わらないことを `tests/unit/loudness/analyze.test.ts` で、`tests/fixtures/generate.mjs` に加えた Vorbis の素材が補正されることを `tests/e2e/us2-loudness.spec.ts` で3ブラウザについて確かめる per FR-010、FR-039、SC-009、research.md の R2 (partial)
- [X] T162 長さが記録されていない WebM(ブラウザや画面録画ソフトが作る録画など)でも、全体の長さを表示し、シークバーと数字キーでシークできるようにする。今は Chrome と Edge で `video.duration` が `Infinity` になり、`src/components/hooks.ts` の `useDuration` が 0 を返すため、長さが「0:00」になり、シークバーが無効になり、数字キーも効かない(`src/controls/commands.ts` の `seekToFraction`)。Firefox では長さが分かり、操作できる。例えば、解析 Worker が `inspect` で求めた長さを使う。`tests/fixtures/generate.mjs` に長さのない WebM(ffmpeg の `-live 1`)を加え、解析が有効なときもオプトアウト中も、長さが表示され、シークバーのクリックと数字キーでその位置に移ることを `tests/e2e/us1-controls.spec.ts` で3ブラウザについて確かめる per FR-006、FR-021、US1-2 (partial)
- [X] T163 通知が、ウィンドウがフォーカスを失っている間も、ポインターが上で止まっている間も、一定時間で消えるようにする(`src/components/Notices.tsx`)。今は、Base UI の Toast が `blur` とホバーで時間を数えるのを止めるため、ファイルを開いてすぐ別のアプリに移ったときや、通知の出る位置にファイルをドロップしてポインターを動かさないときに、通知が映像の上に残り続ける。表示上限を超えて隠れている通知が、見えてから数え始める動作(T149)は保つ。`window` に `blur` を送った後と、ポインターを通知の上に置いたままの両方で通知が消えることを `tests/e2e/us2-unavailable.spec.ts` で3ブラウザについて確かめる per FR-015 (partial)

## Phase 16: Convergence

- [X] T164 Chrome と Edge で実際に鳴る音声を「再生されません」と判定しないようにする(`src/loudness/playable.ts`、`src/loudness/select-track.ts`、`src/loudness/inspect.ts`)。今は、MOV の A-law、µ-law、8ビットの PCM(`pcm-u8`)と、MP4 の Vorbis、MKV の16ビットと24ビットのビッグエンディアンの PCM(`pcm-s16be`、`pcm-s24be`)、MKV の A-law と µ-law(`A_MS/ACM`。Mediabunny は形式を `null` と答える)を持つ動画で、音声が鳴っているのに「このブラウザでは再生されません」と伝え、補正もしない(Chrome 159、Edge 159 で素の `<video>` の出力と `webkitAudioDecodedByteCount` を実測)。Firefox では、MOV と MP4 に入ったものと、MKV の A-law と µ-law は鳴らないので、今の通知を保つ。Firefox は MKV のビッグエンディアンの PCM を雑音として鳴らすので、これも今の扱いのままとし、下のテストでは Firefox を除く。鳴る音声は解析して補正し、`AudioDecoder` が対応しないものは FR-015 の解析できない形式として伝える。形式が `null` でも鳴らない音声(MKV の MP2 など)は、今までどおり FR-045 の通知にする。`tests/fixtures/generate.mjs` に素材を加え、素の `<video>` で音が鳴るかどうかとアプリの通知と補正量が一致することを `tests/e2e/us2-track-selection.spec.ts` で3ブラウザについて確かめる。実測した結果を `research.md` の R5 に書く per FR-010、FR-045、SC-009、research.md の R5 (partial)
- [X] T165 Ogg に入った FLAC を、音声のないファイルとして扱わないようにする(`src/loudness/select-track.ts`、`src/loudness/inspect.ts`)。今は、3ブラウザとも音が鳴るのに、Mediabunny が音声を1つも返さないため、補正も通知もせずに元の音量で再生する(Chrome 159、Edge 159、Firefox 162 で実測)。映像も音声も見つからないファイルをブラウザが開けたなら、音声が鳴っているので、`failed`(`unsupported`)として、形式(分からなければ拡張子)と補正されないことを伝える。映像だけのファイルでは、今までどおり通知しない。`tests/fixtures/generate.mjs` に Ogg の FLAC を加え、通知が出て元の音量で再生され、オプトアウト中は通知が出ないことを `tests/e2e/us2-unavailable.spec.ts` で3ブラウザについて確かめる。`contracts/loudness-worker.md` の `inspected` の表にこの場合を書く per FR-010、FR-015、SC-009 (partial)
- [X] T166 鳴らない PCM の音声を、鳴ると判定しないようにする(`src/loudness/playable.ts`)。今は、Firefox で MKV の32ビットの PCM(`pcm-s32`、`pcm-f32`)を持つ動画を開くと、音が鳴らないのに解析を待って補正し、何も伝えない。Firefox の MKV の `pcm-f64` と、Chrome と Edge の MOV と MP4 の `pcm-s32be` では、鳴らないのに「補正せずに再生します」と伝える(Chrome 159、Edge 159、Firefox 162 で素の `<video>` の出力を実測。Firefox の `mozHasAudio` は `false`、Chrome と Edge の `webkitAudioDecodedByteCount` は 0)。WAV での対応(`wavePcm`)を MKV にも当てはめているのが原因なので、分けて判定する。Firefox でも鳴る MKV の `pcm-u8`、`pcm-s16`、`pcm-s24` と、WAV の32ビットの PCM は、今までどおり補正する。`tests/fixtures/generate.mjs` に素材を加え、FR-045 の通知だけが出て、解析せずに再生が始まることを `tests/e2e/us2-track-selection.spec.ts` で確かめる(依存: T164) per FR-045、research.md の R5 (partial)

## Phase 17: ブラウザが対応しない音声形式を対象外にする

2026-12-27 の仕様の変更(`spec.md` の Clarifications)に伴う。FR-045 は削除したため、これより前のタスクにある FR-045、
`unplayable`、`playable`、「再生されない」ことの通知についての記述は、この Phase の内容に置き換わる。

- [X] T167 音声の選択を、ブラウザの版ごとの対応表なしで行う(`src/loudness/playable.ts`、`src/loudness/select-track.ts`、`src/loudness/inspect.ts`、`src/loudness/protocol.ts`、`src/loudness/client.ts`)。`canPlayType` が再生できないと答えたものを除いて選び、残らなければ除く前の最初の音声を選ぶ。先に `tests/unit/loudness/select-track.test.ts` と `tests/unit/loudness/inspect.test.ts` を書き直す per FR-010、research.md の R5
- [X] T168 音声が再生されないことの状態と通知をなくす(`src/session/types.ts`、`src/session/notices.ts`、`src/session/prepare.ts`、`src/components/messages.ts`)。`tests/unit/session/prepare.test.ts` と `tests/unit/session/prepare-cache.test.ts` も直す(依存: T167) per spec.md の Assumptions
- [X] T169 E2E テストから、ブラウザが鳴らさない音声の確認を除く(`tests/e2e/us2-track-selection.spec.ts`、`tests/e2e/us2-unavailable.no-webcodecs.spec.ts`)。形式ごとの確認は、素の `<video>` で鳴るブラウザでだけ行い、ブラウザごとの期待値を持たない。使わなくなった素材を `tests/fixtures/generate.mjs` から消す(依存: T168) per FR-010、FR-015
- [ ] T170 すべてのテストを実行し、結果を `quickstart.md` の「実行の記録」に書く(依存: T169)
