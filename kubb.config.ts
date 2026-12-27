import { adapterOas } from "@kubb/adapter-oas";
import { pluginZod } from "@kubb/plugin-zod";
import { defineConfig } from "kubb/config";

// GitHub REST API の OpenAPI。版を固定するため、rest-api-description のコミットを指す
const SPEC =
  "https://raw.githubusercontent.com/github/rest-api-description/969698b2f8d0d511d3ed208a3868d0772d4f5df6/descriptions/api.github.com/api.github.com.json";

// server/lib/github.ts が呼んでいるエンドポイントだけを生成する
const include = [
  "users/get-authenticated",
  "codespaces/list-for-authenticated-user",
  "codespaces/stop-for-authenticated-user",
  "billing/get-github-billing-usage-summary-report-user",
  "billing/get-github-billing-usage-report-user",
  "billing/get-github-billing-ai-credit-usage-report-user",
  "repos/list-for-user",
  "repos/list-for-authenticated-user",
  "actions/list-workflow-runs-for-repo",
].map((pattern) => ({ type: "operationId" as const, pattern }));

export default defineConfig({
  input: SPEC,
  output: { path: "./server/gen/github", clean: true },
  // id などの int64 は number で受ける（res.json() の時点で number なので bigint にしても精度は戻らない）
  adapter: adapterOas({ integerType: "number" }),
  plugins: [pluginZod({ include, inferred: true })],
});
