---
name: test
description: How to write and fix tests in QuotaDash and meet the coverage requirement (100% for C0–C2). Use when code was added or changed, when pnpm test:coverage fails, or when the user asks to write tests or raise coverage (e.g. 「テストを書いて」「カバレッジを上げて」).
---

# Testing QuotaDash

CI requires **100% statement (C0), branch (C1) and condition (C2) coverage** in this repository. When you add code, add its tests in the same PR.

## 1. Workflow

1. Open the `*.test.ts(x)` next to the file you changed and follow its style (fake data, how mocks are built). If there is none, create one in the same place
2. Beyond the happy path, go through the boundary, null, empty, 0 and error cases in "3. Test case checklist" one by one and add the missing ones
3. Run only the relevant tests first
   ```bash
   vp test run path/to/file.test.ts   # one file
   vp test run --project server       # Worker side only
   vp test run --project client       # UI side only
   ```
4. Finally, run everything in the same order as CI
   ```bash
   pnpm lint && pnpm typecheck && pnpm test:coverage
   ```
5. If `test:coverage` fails, fix it by following "5. When coverage falls short"

## 2. What goes where

| Target | Project | Environment | Location |
|---|---|---|---|
| Worker (Hono), `server/lib/*` | `server` | node | `server/**/*.test.ts` |
| Shared functions (`shared/*`) | `server` | node | `shared/**/*.test.ts` |
| UI, hooks, `src/lib/*` | `client` | jsdom | `src/**/*.test.{ts,tsx}` |
| Service Worker (`public/sw.js`) | `client` | jsdom | `public/sw.test.ts` |

- Import `describe`, `it`, `expect`, `vi`, etc. from `vite-plus/test`, not `vitest`
- Write test names in Japanese and state **what is being verified** (e.g. `'期限が近ければ日数と再発行のリンク'`)
- Only `*.css.ts`, `src/lib/types.ts` and `testing/` are excluded from coverage. Do not work around gaps with `/* istanbul ignore */` or by adding to `test.coverage.exclude` in `vite.config.ts`

## 3. Test case checklist

100% coverage only guarantees that every line and branch was executed. Each time you write tests, check every item below and skip only those that do not apply (do not force values that the types rule out).

| Aspect | Values to use | Example |
|---|---|---|
| Boundaries | Exactly the threshold, one step before, one step after (catches `<` vs `<=` mix-ups) | `shared/tokens.test.ts`: 15, 14, 0.1 and 0 days left |
| null / undefined | Fields whose type allows `\| null` or `?` | `expiresAt: null` → `never` |
| Empty | `''`, whitespace only, `[]`, `{}` | 0 repositories, empty name |
| 0 | 0, negative numbers, division by a limit of 0 | Usage 0, limit 0 |
| Errors | 401/403/500, `fetch` failure, broken JSON, unexpected shape, empty KV | `server/lib/section.test.ts`: 403 → `forbidden`, anything else → `error`, and a thrown value that is not an Error |
| Invalid dates, NaN | `new Date('x')` (becomes `NaN`), `Number('')` | `shared/tokens.test.ts`: an unreadable expiry is `error`, not `ok` / `src/lib/format.test.ts`: the UI shows 「—」, not `NaN` |
| Duplicates | The same value, values differing only in case, different things with the same name. Is the limit compared with the count after deduplication? | `uniqueRepos` in `shared/repos.ts`: `['a/b', 'A/B']` → 1 item (the first one is kept) |
| Ordering | Input in random order, equal keys, null keys. If the list is sorted and then truncated, is the correct end cut off? | `CodespacesPanel.tsx`: by state, then most recently used first within the same state, with `last_used_at: null` last |
| Time zones, date changes | Just before and after midnight, end and start of a month, February (leap years), 31-day months, both `UTC` and `+09:00` notation | `billingPeriod` in `workersBuilds.ts`: in `Asia/Tokyo`, `2026-11-30T15:00Z` belongs to the December period |

- **Distinguish 0 from null**: `||` also replaces 0 and `''` with the default. If 0 is a meaningful value, use `??` and write separate cases for 0 and null
- **UI**: verify what is displayed when empty or null data arrives (e.g. 「データなし」), and also that the text `NaN`, `undefined` or `null` does not appear on screen
- For error cases, do not stop at "it does not crash": verify the returned `SectionState`, the message and what is displayed
- Lay out boundary values as an `it.each` table
- **If a test reveals a bug**, do not adjust the expected value to match the current implementation. If you are not sure whether it should be fixed, ask the owner before writing the test

## 4. Tools and common patterns

### Shared fake data and environments

- `src/testing/fixtures.ts`: `dashboard({...})` (default `DashboardResponse`; override only the fields you need), `NOW`, `ago(minutes)`, `build()` and others
- `server/testing/fakeEnv.ts`: `fakeEnv({...})` (the Worker's `Env`), `fakeKv()` (writes are recorded in `puts`), `json(body)`, `PUSH_VARS` (variables that enable push notifications)
- `src/testing/previewMock.ts`: switches the static preview on and off. Put this at the top of the test file
  ```ts
  vi.mock('@/lib/preview', () =>
    import('@/testing/previewMock').then((m) => m.previewModule),
  );
  ```
  and call `setPreview(true)` in the tests that verify the preview side
- After each test, `src/testing/setup.ts` runs `cleanup`, `vi.restoreAllMocks()`, `vi.unstubAllGlobals()`, `vi.useRealTimers()` and `localStorage.clear()`. You do not need to restore these yourself

### Time

- Fix the clock in time-dependent tests with `vi.useFakeTimers({ now: NOW, toFake: ['Date'] })`. With `toFake: ['Date']`, `setTimeout` and Promises keep working normally
- Build values such as 「あと N 日」 (N days left) relative to `NOW` (`new Date(NOW.getTime() + n * 86_400_000).toISOString()`)

### External APIs (GitHub, Cloudflare, etc.)

- Never access them for real. Replace `fetch` with `vi.stubGlobal('fetch', fetchMock)` and return a response per path (see `routes()` in `server/lib/cloudflare.test.ts`)
- For modules that hold an internal cache (`getUser`, `getWorkersBuilds`, etc.), call `vi.resetModules()` in `beforeEach` and reload them every time with `const load = () => import('./xxx')`
- When testing higher-level code (`server/index.ts`, etc.), replace the lower-level functions entirely with `vi.mock('./lib/github', ...)` and set results with `vi.mocked(fn).mockResolvedValue(...)`

### UI (React)

- Use `render`, `screen`, `fireEvent` and `within` from Testing Library, and query by role and name (`getByRole('tab', { name: 'トークン' })`). Do not query by class name
- Verify visual state with class names imported from the component's `style.css.ts` (`toHaveClass(pillLevel.warn)`)
- To replace hooks, use `vi.mock('@/hooks/usePush', () => ({ usePush: vi.fn() }))` and set the state with `vi.mocked(usePush).mockReturnValue(...)`
- For components whose state lives in the parent (`SettingsPage`, etc.), define a small `Harness` at the top level of the test file to hold the state (if defined inside a function, it is recreated on every render and loses its state)
- Missing from jsdom: for `window.scrollTo`, use `vi.spyOn(window, 'scrollTo').mockImplementation(() => {})`. When replacing `location`, include the hash too, e.g. `hash: ''` (`useRoute` reads `location.hash`)

## 5. When coverage falls short

`pnpm test:coverage` can fail at two stages.

### C0 and C1 (istanbul thresholds)

In the output table, look for files below 100 and their `Uncovered Line #s`. For details, open `coverage/index.html` (lines are highlighted in red and yellow). Work out an input that reaches the uncovered line or branch and add a test for it.

### C2 (`scripts/check-condition-coverage.mjs`)

```
条件網羅（C2）を満たしていない条件が 2 件あります
  src/components/Settings/TokensSection.tsx:85:5 「status.level !== 'invalid'」が偽になるテストがありません
```

(The first line gives the number of conditions that do not satisfy C2; each following line says that no test makes that condition false.)

- It checks whether **each operand** of `&&` / `||` / `??` has been both true and false (for `??`, both null/undefined and anything else)
- The rightmost operand is checked only when the whole expression is the condition of an `if` or ternary (the right side of `a || 'fallback'` or `cond && <JSX />` is a value, so it is not checked)
- How to fix
  1. Open the reported file, line and operand, and find an input that flips only that operand. To make `b` false in `a && b`, keep `a` true
  2. An `it.each` table with one row per state makes gaps easy to spot (see `TokensSection.test.tsx` and `NotificationsSection.test.tsx`)
  3. An operand that can never take one of the values is a sign of a redundant condition. Do not force it in a test; **simplify the condition in the code** (remove the unneeded operand, narrow the type, or return early)

## 6. Common pitfalls

- When you add a field to a type such as `DashboardResponse`, also update `src/testing/fixtures.ts`, `src/lib/debug.ts` (fake data for the static preview) and `data()` in `src/lib/debug.test.ts`. Otherwise you get type errors or failing tests
- When you add a field to `DebugSettings` in `useSettings`, add it to both `EMPTY_DEBUG` and `load()`, and to the saved-data round-trip test in `useSettings.test.ts`
- When you change UI text, also update the tests that query by that text (`getByText`, `name` in `getByRole`)
- For code that calls `console.log` / `console.error`, silence the output in tests with `vi.spyOn(console, 'log').mockImplementation(() => {})` and, if needed, verify that it was called
- `vp check` (Oxlint and Oxfmt) also applies to test files. Format with `pnpm lint:fix` before committing
