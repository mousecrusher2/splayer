import { defineConfig } from 'oxlint'

/**
 * `correctness`、`suspicious`、`perf`、`pedantic` はすべて使い、合わないものだけを理由とともに外す。ほかの分類からは、
 * 誤りを防ぐものを選んで加える。
 */
export default defineConfig({
  plugins: ['eslint', 'typescript', 'unicorn', 'oxc', 'react', 'jsx-a11y', 'import', 'promise'],
  jsPlugins: ['eslint-plugin-better-tailwindcss'],
  options: { typeAware: true, reportUnusedDisableDirectives: 'error' },
  settings: { 'better-tailwindcss': { entryPoint: 'src/index.css' } },
  ignorePatterns: [
    '.claude',
    '.specify',
    'specs',
    'crates',
    'dist',
    'src/components/ui',
    'tests/fixtures/ytdlp',
  ],
  categories: { correctness: 'error', suspicious: 'error', perf: 'error', pedantic: 'error' },
  rules: {
    // React Compiler が最適化をあきらめる書き方も見つける。
    'react/invariant': 'error',
    'react/rule-suppression': 'error',
    'react/syntax': 'error',
    'react/todo': 'error',
    'react/unsupported-syntax': 'error',
    'react/button-has-type': 'error',
    'react/no-danger': 'error',
    'react/only-export-components': 'error',

    'better-tailwindcss/enforce-canonical-classes': 'error',
    'better-tailwindcss/enforce-consistent-class-order': 'error',
    'better-tailwindcss/enforce-consistent-important-position': 'error',
    'better-tailwindcss/enforce-consistent-variable-syntax': 'error',
    'better-tailwindcss/enforce-consistent-variant-order': 'error',
    'better-tailwindcss/enforce-shorthand-classes': 'error',
    'better-tailwindcss/no-concatenated-classes': 'error',
    'better-tailwindcss/no-conflicting-classes': 'error',
    'better-tailwindcss/no-deprecated-classes': 'error',
    'better-tailwindcss/no-duplicate-classes': 'error',
    'better-tailwindcss/no-unknown-classes': 'error',
    'better-tailwindcss/no-unnecessary-whitespace': 'error',

    'eslint/no-console': 'error',
    'eslint/no-param-reassign': 'error',
    'eslint/no-template-curly-in-string': 'error',
    'eslint/no-unreachable-loop': 'error',
    'eslint/no-useless-assignment': 'error',
    'eslint/no-var': 'error',
    'eslint/object-shorthand': 'error',
    'eslint/prefer-const': 'error',
    'import/no-cycle': 'error',
    'import/no-duplicates': 'error',
    'import/no-mutable-exports': 'error',
    'typescript/consistent-type-exports': 'error',
    'typescript/consistent-type-imports': 'error',
    // メソッドの形で書くと、引数の型が厳密に検査されない。
    'typescript/method-signature-style': 'error',
    'typescript/no-explicit-any': 'error',
    'typescript/no-import-type-side-effects': 'error',
    'typescript/no-non-null-assertion': 'error',
    'typescript/prefer-optional-chain': 'error',
    'typescript/prefer-readonly': 'error',
    'typescript/use-unknown-in-catch-callback-variable': 'error',
    'unicorn/no-abusive-eslint-disable': 'error',
    'unicorn/prefer-node-protocol': 'error',
    'unicorn/prefer-number-properties': 'error',
    'unicorn/prefer-optional-catch-binding': 'error',
    'unicorn/throw-new-error': 'error',

    // 使い方に合わせて緩める。
    'eslint/eqeqeq': ['error', 'always', { null: 'ignore' }],
    'eslint/no-underscore-dangle': ['error', { allow: ['__wbg_set_wasm', '__wbindgen_start'] }],
    'import/no-unassigned-import': ['error', { allow: ['**/*.css'] }],
    'typescript/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
    // 空の文字列と `null` は、どちらも「ない」とみなす。0 は意味を持つので、数値は許さない。
    'typescript/strict-boolean-expressions': [
      'error',
      { allowNullableBoolean: true, allowNullableString: true },
    ],
    'typescript/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
    'unicorn/no-useless-undefined': ['error', { checkArguments: false }],

    // この構成では誤って報告する。

    // `?worker&inline` を読めない。型検査で確かめている。
    'import/default': 'off',
    // JSX の変換が `react/jsx-runtime` を読み込む。
    'react/react-in-jsx-scope': 'off',
    // Worker の `postMessage` に、この引数はない。
    'unicorn/require-post-message-target-origin': 'off',
    // 関数の中で書き換える変数を、変わらないものとみなす。
    'eslint/no-loop-func': 'off',
    'eslint/no-unmodified-loop-condition': 'off',
    'unicorn/consistent-function-scoping': 'off',

    // 従うと動作が変わる。

    // 通知の途中で登録が増減してもよいよう、写しを回す。
    'unicorn/no-useless-spread': 'off',
    // 1文字を1バイトとして扱う箇所で使う。
    'unicorn/prefer-code-point': 'off',
    // `Number('')` は `NaN` ではなく 0 になる。
    'unicorn/prefer-number-coercion': 'off',
    // XML では、名前空間の扱いが異なる。
    'unicorn/prefer-query-selector': 'off',

    // 型検査か、ほかのルールで足りる。

    // `typescript/require-await` を使う。
    'eslint/require-await': 'off',
    'promise/always-return': 'off',
    'typescript/consistent-return': 'off',
    'unicorn/no-array-callback-reference': 'off',

    // 書き方の好みにとどまる。
    'eslint/max-classes-per-file': 'off',
    'eslint/max-depth': 'off',
    'eslint/max-lines': 'off',
    'eslint/max-lines-per-function': 'off',
    // 順に待つのは、メモリを使い切らないためである。
    'eslint/no-await-in-loop': 'off',
    'eslint/require-unicode-regexp': 'off',
    'import/max-dependencies': 'off',
    'oxc/no-map-spread': 'off',
    'typescript/prefer-readonly-parameter-types': 'off',
    'typescript/strict-void-return': 'off',
    'unicorn/prefer-add-event-listener': 'off',
  },
  overrides: [
    {
      files: ['*.config.ts'],
      rules: {
        // `JSON.parse` の結果を、決まった形とみなす。
        'typescript/no-unsafe-assignment': 'off',
        'typescript/no-unsafe-member-access': 'off',
      },
    },
    {
      files: ['tests/**'],
      rules: {
        // 偽物の部品と、ページから受け取る値には、正確な型を付けない。
        'typescript/no-extraneous-class': 'off',
        'typescript/no-non-null-assertion': 'off',
        'typescript/no-unsafe-argument': 'off',
        'typescript/no-unsafe-assignment': 'off',
        'typescript/no-unsafe-call': 'off',
        'typescript/no-unsafe-member-access': 'off',
        'typescript/no-unsafe-return': 'off',
        'typescript/no-unsafe-type-assertion': 'off',
        'typescript/prefer-promise-reject-errors': 'off',
        'typescript/require-await': 'off',
        'typescript/unbound-method': 'off',
        'eslint/no-console': 'off',
        'eslint/no-promise-executor-return': 'off',
      },
    },
    {
      files: ['tests/unit/**'],
      plugins: ['vitest'],
      rules: {
        'vitest/no-conditional-in-test': 'off',
        // 複数のテストで使う確認を、関数にまとめている。
        'vitest/no-standalone-expect': 'off',
        'vitest/require-mock-type-parameters': 'off',
        // 画面に出さない文言は、テストで固定しない。
        'vitest/require-to-throw-message': 'off',
      },
    },
    {
      files: ['tests/e2e/**'],
      rules: {
        // Playwright の `use` を、React のものとみなす。
        'react/rules-of-hooks': 'off',
        // 再生中の音を取り出す方法が、ほかにない。
        'typescript/no-deprecated': 'off',
      },
    },
    {
      files: ['tests/fixtures/*.mjs'],
      rules: {
        // 型を書いていない。
        'typescript/strict-boolean-expressions': 'off',
        // 変えると、素材がすべて作り直しになる。
        'unicorn/prefer-import-meta-properties': 'off',
      },
    },
  ],
})
