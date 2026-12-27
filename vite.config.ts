import { resolve } from "node:path";
import cloudflareOxlint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { vanillaExtractPlugin } from "@vanilla-extract/vite-plugin";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { Plugin } from "vite-plus";

const PAGES_MODE = "pages";
const alias = { "@": resolve(import.meta.dirname, "./src") };

const stripManifest = (): Plugin => ({
  name: "strip-manifest",
  transformIndexHtml: (html) => html.replace(/<link rel="manifest"[^>]*>/, ""),
});

export default defineConfig(({ mode }) => {
  const isPages = mode === PAGES_MODE;
  const isTest = mode === "test";
  return {
    staged: {
      "*": "vp check --fix --no-error-on-unmatched-pattern",
    },
    fmt: {
      printWidth: 80,
      sortImports: { newlinesBetween: false },
      ignorePatterns: ["**/*.md", "server/gen/**", "server/gql/**"],
      overrides: [
        { files: ["**/*.jsonc"], options: { trailingComma: "none" } },
      ],
    },
    lint: {
      extends: [cloudflareOxlint],
      env: cloudflareOxlint.env,
      ignorePatterns: [
        ...cloudflareOxlint.ignorePatterns,
        "server/gen/**",
        "server/gql/**",
      ],
      categories: { correctness: "error" },
      plugins: ["react", "jsx-a11y", "vitest"],
      options: { typeAware: true, typeCheck: true, denyWarnings: true },
      jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
      rules: {
        "jsx-a11y/prefer-tag-over-role": "off",
        "vitest/require-mock-type-parameters": "off",
        "vitest/valid-expect": ["error", { maxArgs: 2 }],
        "vite-plus/prefer-vite-plus-imports": "error",
        "vite-plus/vitest-matcher-types": "error",
        "prefer-template": "error",
        "no-unused-vars": [
          "error",
          { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
        ],
        "react/only-export-components": [
          "error",
          { allowConstantExport: true },
        ],
        "react/set-state-in-effect": "off",
      },
      overrides: [
        {
          files: ["**/*.test.tsx", "src/testing/**"],
          rules: { "react/only-export-components": "off" },
        },
        {
          files: ["src/components/Settings/FavoritesTab.tsx"],
          rules: { "jsx-a11y/control-has-associated-label": "off" },
        },
        {
          files: ["**/*.test.{ts,tsx}"],
          rules: { "typescript/no-base-to-string": "off" },
        },
        {
          files: ["server/**", "src/main.tsx", "scripts/**"],
          rules: { "no-console": "off" },
        },
        {
          files: ["public/**/*.js"],
          env: { serviceworker: true },
        },
      ],
    },
    base: isPages ? (process.env.PAGES_BASE ?? "/quotadash/") : "/",
    resolve: { alias },
    plugins: lazyPlugins(() => [
      react(),
      vanillaExtractPlugin({ identifiers: isPages ? "short" : undefined }),
      !isPages && !isTest && cloudflare(),
      isPages && stripManifest(),
      mode === "analyze" && visualizer(),
    ]),
    build: isPages ? { outDir: "dist-pages" } : undefined,
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: "react-vendor",
                    test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                    priority: 30,
                  },
                  {
                    name: "charts-vendor",
                    test: /node_modules[\\/](recharts|d3|d3-[^\\/]+)[\\/]/,
                    priority: 20,
                  },
                  {
                    name: "other-vendor",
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
      projects: [
        {
          extends: false,
          plugins: [
            cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" } }),
          ],
          resolve: { alias },
          test: {
            name: "server",
            include: ["server/**/*.test.ts", "shared/**/*.test.ts"],
            setupFiles: ["./server/testing/setup.ts"],
          },
        },
        {
          extends: false,
          plugins: [react(), vanillaExtractPlugin()],
          resolve: { alias },
          test: {
            name: "client",
            include: ["src/**/*.test.{ts,tsx}", "public/**/*.test.ts"],
            environment: "jsdom",
            setupFiles: ["./src/testing/setup.ts"],
          },
        },
      ],
      coverage: {
        provider: "istanbul",
        include: ["src/**", "server/**/*.ts", "shared/**/*.ts", "public/sw.js"],
        exclude: [
          "**/*.test.{ts,tsx}",
          "**/testing/**",
          "**/*.css.ts",
          "src/lib/types.ts",
          "server/gen/**",
          "server/gql/**",
        ],
        reporter: ["text", "html", "json", "json-summary"],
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
