import { resolve } from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig, type Plugin, lazyPlugins } from 'vite-plus';

const PAGES_MODE = 'pages';
const alias = { '@': resolve(import.meta.dirname, './src') };

const stripManifest = (): Plugin => ({
  name: 'strip-manifest',
  transformIndexHtml: (html) => html.replace(/<link rel="manifest"[^>]*>/, ''),
});

export default defineConfig(({ mode }) => {
  const isPages = mode === PAGES_MODE;
  const isTest = mode === 'test';
  return {
    staged: {
      '*': 'vp check --fix --no-error-on-unmatched-pattern',
    },
    fmt: {
      printWidth: 80,
      singleQuote: true,
      semi: true,
      arrowParens: 'always',
      endOfLine: 'lf',
      sortImports: { newlinesBetween: false },
      ignorePatterns: [
        'dist/**',
        'dist-pages/**',
        'coverage/**',
        // 文書と YAML は手で整える
        '**/*.md',
      ],
      overrides: [
        { files: ['**/*.jsonc'], options: { trailingComma: 'none' } },
      ],
    },
    lint: {
      ignorePatterns: ['dist/**', 'dist-pages/**', 'coverage/**'],
      plugins: [
        'eslint',
        'typescript',
        'unicorn',
        'oxc',
        'react',
        'jsx-a11y',
        'vitest',
      ],
      jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
      rules: {
        'vite-plus/prefer-vite-plus-imports': 'error',
        'vite-plus/vitest-matcher-types': 'error',
        curly: 'error',
        'prefer-const': 'error',
        'prefer-template': 'error',
        'no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        'typescript/no-explicit-any': 'error',
        'typescript/no-non-null-assertion': 'error',
        'react/rules-of-hooks': 'error',
        'react/exhaustive-deps': 'error',
        'react/only-export-components': [
          'error',
          { allowConstantExport: true },
        ],
        // マウント時の取得（effect から fetch して state に入れる）は意図した使い方
        'react/set-state-in-effect': 'off',
        // role="status" は output に置き換えず、そのまま使う
        'jsx-a11y/prefer-tag-over-role': 'off',
        // モックの型は typeCheck で確かめている
        'vitest/require-mock-type-parameters': 'off',
        // Vitest の expect は第2引数にメッセージを取れる
        'vitest/valid-expect': ['error', { maxArgs: 2 }],
      },
      overrides: [
        {
          // Fast Refresh の対象にならないファイル
          files: ['**/*.test.tsx', 'src/testing/**'],
          rules: { 'react/only-export-components': 'off' },
        },
        {
          // datalist の option は value が候補の表示になるので、ラベルはいらない
          files: ['src/components/Settings/FavoritesTab.tsx'],
          rules: { 'jsx-a11y/control-has-associated-label': 'off' },
        },
        {
          // fetch のモックは input や body を String() で文字列にして確かめる
          files: ['**/*.test.{ts,tsx}'],
          rules: { 'typescript/no-base-to-string': 'off' },
        },
        {
          // JS は型チェックされないので、未定義の変数は lint で見つける
          files: ['public/**/*.js'],
          env: { serviceworker: true },
          rules: { 'no-undef': 'error' },
        },
        {
          files: ['scripts/**/*.mjs'],
          env: { node: true },
          rules: { 'no-undef': 'error' },
        },
      ],
      options: { typeAware: true, typeCheck: true, denyWarnings: true },
    },
    base: isPages ? (process.env.PAGES_BASE ?? '/quotadash/') : '/',
    resolve: { alias },
    plugins: lazyPlugins(() => [
      react(),
      vanillaExtractPlugin({ identifiers: isPages ? 'short' : undefined }),
      // server/index.ts(Hono) を Workers ランタイムで動かす。dev でも /api が同じオリジンで動く
      // （テストは Node / jsdom で動かすので読み込まない）
      !isPages && !isTest && cloudflare(),
      isPages && stripManifest(),
      mode === 'analyze' && visualizer(),
    ]),
    server: {
      port: 5173,
    },
    build: isPages ? { outDir: 'dist-pages', emptyOutDir: true } : undefined,
    // ベンダー分割はブラウザ向けのビルドだけ（Worker は1ファイルのままでよい）
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: 'react-vendor',
                    test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                    priority: 30,
                  },
                  {
                    name: 'charts-vendor',
                    test: /node_modules[\\/](recharts|d3|d3-[^\\/]+)[\\/]/,
                    priority: 20,
                  },
                  {
                    name: 'other-vendor',
                    test: /node_modules/,
                    priority: 10,
                  },
                ],
              },
            },
          },
        },
      },
    },
    test: {
      // extends: false … ルートのプラグインを引き継がず、必要なものだけを各プロジェクトで読む
      projects: [
        {
          extends: false,
          // Worker（Hono）と共有の型・関数
          resolve: { alias },
          test: {
            name: 'server',
            include: ['server/**/*.test.ts', 'shared/**/*.test.ts'],
            environment: 'node',
          },
        },
        {
          extends: false,
          // React・Service Worker
          plugins: [react(), vanillaExtractPlugin()],
          resolve: { alias },
          test: {
            name: 'client',
            include: ['src/**/*.test.{ts,tsx}', 'public/**/*.test.ts'],
            environment: 'jsdom',
            setupFiles: ['./src/testing/setup.ts'],
          },
        },
      ],
      coverage: {
        // istanbul は && / || / ?? の各項も分岐として数えるので、
        // 分岐（C1）に加えて条件（C2）の真偽も網羅できているかを確認できる
        provider: 'istanbul',
        include: ['src/**', 'server/**/*.ts', 'shared/**', 'public/sw.js'],
        exclude: [
          '**/*.test.{ts,tsx}',
          '**/testing/**',
          // スタイル定義（vanilla-extract）と型だけのファイル
          '**/*.css.ts',
          'src/lib/types.ts',
        ],
        reporter: ['text', 'html', 'json', 'json-summary'],
        thresholds: {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
      },
    },
  };
});
