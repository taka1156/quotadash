# QuotaDash 構成整理仕様

## 目的

- AIに書かせる前提で、置き場所と依存方向の判断を毎回発生させない
- 管理対象はファイル数ではなく、人間・AIが判断して直す箇所の数
- ルールは例外ゼロで機械的に強制できる形にする
- 妥協した層分けは入れない。乗らないものが出たら分類を見直す

## 原則

- 挙動変更と構成変更を同じPRに混ぜない
- Entity / Repository / UseCase は作らない
- 生成物は手で編集しない。判断箇所は設定ファイルだけに置く
- 境界ルール（no-restricted-imports / no-restricted-globals）に例外overrideを置かない
- デプロイ単位は1 Workerのまま変えない

## 目標構成

```text
quotadash/
  apps/
    frontend/          # React
      src/
        components/
        hooks/
        pages/
        lib/           # 解体はph2
        App.tsx
        main.tsx
      public/
      package.json
      vite.config.ts
      tsconfig.json
    backend/           # Hono / Worker / Cron
      src/
        index.ts
        gen/github/    # Kubb生成物
      kubb.config.ts
      vite.config.ts
      wrangler.jsonc
      package.json
      tsconfig.json
  packages/
    shared/            # 両方で使う型と純粋ロジック
      src/
        api.ts         # APIの入出力の契約（zodスキーマと型）
        types.ts
        serviceStatus.ts
        tokens.ts
        repos.ts
      package.json
  scripts/
  package.json         # workspace全体の入口
  pnpm-workspace.yaml
  vite.config.ts       # staged / fmt / lint / テストのプロジェクト分け / カバレッジ
```

## 依存ルール

| 置き場所 | importしてよいもの |
| --- | --- |
| `packages/shared` | なし |
| `apps/frontend` | `packages/shared` |
| `apps/backend` | `packages/shared` |
| root | なし（実行の入口と共通設定だけ） |

禁止:

- frontendからbackendをimportする（型も含む）
- backendからfrontend / Reactをimportする
- sharedからapps配下をimportする

## ph0: API契約をsharedへ移す

### 範囲

- APIの入出力のzodスキーマと型を `shared/api.ts` に移す
- backendのvalidatorと応答を `shared/api.ts` のスキーマに合わせる
- frontendはhcをやめ、sharedのスキーマで検証する自前のfetchに戻す
- frontendから `server/` へのimportをなくす

### やらないこと

- 挙動変更
- ディレクトリの移動（ph1でやる）

### 完了条件

- `vp check` / `vp test run` が通る
- カバレッジ C0 / C1 / C2 が100%を保つ
- `src/` から `server/` へのimportが0件

## ph1: モノレポ化（apps/frontend と apps/backend に切る）

### 範囲

- `src/` 配下を `apps/frontend/src/` へ移す
- `server/` 配下を `apps/backend/src/` へ移す
- `shared/` 配下を `packages/shared/src/` へ移す
- `public/` を `apps/frontend/public/` へ移す
- `kubb.config.ts` と生成物を `apps/backend` 配下へ移す
- pnpm workspace化し、各packageに `package.json` / `tsconfig.json` を置く
- rootの `vite.config.ts` にはstaged / fmt / lint / テストのプロジェクト分け / カバレッジを残し、ビルド設定は依存先のappに置く（React・vanilla-extractは `apps/frontend`、`@cloudflare/vite-plugin` は `apps/backend`）。`wrangler.jsonc` はbackendへ置く
- rootのscriptsは build / check / test / deploy の入口だけにする

### やらないこと

- libの解体
- 挙動変更
- デプロイ単位の分割
- APIパス・認証・同一オリジン構成の変更

### 完了条件

- `vp install` が通る
- `vp check` が通る
- `vp test run` が通る
- カバレッジ C0 / C1 / C2 が100%を保つ
- frontendビルド成果物をbackendのWorkerが静的配信できる
- 静的プレビュー（pagesモード）が動く
- Workers Buildsのコマンド見た目が変わらない

## ph2: frontendのlib解体（薄いオニオン）

### 配置

| 置き場所 | 役割 | importしてよいもの |
| --- | --- | --- |
| `apps/frontend/src/domain` | 判断と計算 | `packages/shared` のみ |
| `apps/frontend/src/infra` | 外部接続 | `packages/shared` のみ |
| `apps/frontend/src/features/debug` | モックとデバッグ上書き | domain / infra / shared |
| `apps/frontend/src/ui` | 表示 | domain / shared |

### ファイル対応

| 現在 | 移動先 |
| --- | --- |
| `lib/actionsQuota.ts` | `domain/actionsQuota.ts` |
| `lib/codespacesQuota.ts` | `domain/codespacesQuota.ts` |
| `lib/cloudflareUsage.ts` | `domain/cloudflareUsage.ts` |
| `lib/plans.ts` | `domain/plans.ts` + `ui/planLabels.ts` に分割 |
| `lib/pulls.ts` | `domain/pulls.ts` |
| `lib/workerBuildKind.ts` | `domain/workerBuildKind.ts` |
| `lib/tokens.ts` | `domain/tokenAlerts.ts`（shared再exportは削除） |
| `lib/api.ts` | `infra/api.ts` |
| `lib/storage.ts` | `infra/storage.ts` |
| `lib/preview.ts` | `infra/env.ts` |
| `lib/debug.ts` | `features/debug/mock.ts` + `features/debug/applyDebug.ts` + `domain/resolvePlans.ts` に分割 |
| `lib/format.ts` | `ui/format.ts` |
| `lib/sectionStatus.ts` | `ui/statusText.ts` |
| `lib/tour.ts` | `ui/tour.ts` |
| `lib/tour.css.ts` | `ui/tour.css.ts` |
| `lib/types.ts` | 削除。`packages/shared` から直接importする |
| `lib/serviceStatus.ts` | 削除。`packages/shared` から直接importする |

### 追加の移動

- `Settings` / `ServiceTab` の型を `hooks/useSettings` から `domain/settings.ts` へ移す
- debugとtourの hooks への逆流importを解消する
- plansのlabel / unitなど表示文言をdomainに置かない
- テストは対象ファイルと同居のまま一緒に移す。assertionは変えない

### やらないこと

- Entity / Repository / UseCase の導入
- backend側の層分け
- 挙動変更

### 完了条件

- `src/lib` が存在しない
- 全ファイルの行き先が例外なく決まっている
- `vp check` / `vp test run` / カバレッジ100% が通る

## ph3: 強制と後片付け

### 範囲

- oxlintの `no-restricted-imports` をディレクトリ別overrideで設定する
- 相対パスでも迂回できないようパターンに含める
- domainでは `fetch` / `localStorage` / `document` / `window` を `no-restricted-globals` で禁止する
- frontendからbackendへのimportを型も含めて禁止する
- 生成物（backendのgen配下）はlint対象外のまま維持する
- READMEの構成図・パス表記・開発コマンドを新構成に合わせる
- 旧パス（`src/` / `server/` / `shared/`）への参照が残っていないことを確認する

### やらないこと

- 新しい層や部品の追加
- 境界ルールへの例外overrideの追加

### 完了条件

- 境界を越えるimportを書くとlintエラーになる
- 境界ルールの例外overrideが0件
- `vp check` / `vp test run` / カバレッジ100% / ビルド / 静的プレビューが通る
- デプロイ後の画面・API・Cron・通知が従来どおり動く
