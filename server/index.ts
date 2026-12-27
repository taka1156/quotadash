import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { validator } from "hono/validator";
import { z } from "zod";
import { CSRF_HEADER, CSRF_VALUE } from "../shared/types";
import type {
  ApiErrorBody,
  DashboardApiResponse,
  PullsResponse,
  PushConfigResponse,
  RepoCandidatesResponse,
  WorkersBuildsResponse,
} from "../shared/types";
import { numVar } from "./env";
import type { AppEnv, Env } from "./env";
import { cloudflareAccess } from "./lib/access";
import {
  CloudflareError,
  getCloudflareToken,
  getWorkersBuilds,
  workersConfigured,
} from "./lib/cloudflare";
import { getCloudflareUsage } from "./lib/cloudflareUsage";
import {
  currentPeriod,
  GithubError,
  getBillingSummary,
  getGithubToken,
  getPremiumRequests,
  getUser,
  listCodespaces,
  listRecentRuns,
  stopCodespace,
} from "./lib/github";
import { checkForgottenCodespaces } from "./lib/notify";
import {
  listPullRequests,
  listRepoCandidates,
  parseRepoList,
} from "./lib/pulls";
import {
  deleteSubscription,
  parseSubscription,
  pushEnabled,
  saveSubscription,
  sendToAll,
} from "./lib/push";
import { messageOf, settle, unconfigured } from "./lib/section";
import { getServiceStatus } from "./lib/serviceStatus";
import { checkServiceStatus } from "./lib/statusNotify";
import { checkTokenExpiry } from "./lib/tokenNotify";

const api = new Hono<AppEnv>().basePath("/api");

api.use(secureHeaders());
api.use(cloudflareAccess);
api.use(async (c, next) => {
  // 非GETはカスタムヘッダー必須（クロスオリジンからは preflight で弾かれる）
  if (c.req.method !== "GET" && c.req.header(CSRF_HEADER) !== CSRF_VALUE) {
    return c.json<ApiErrorBody>({ error: "Forbidden" }, 403);
  }
  await next();
  c.header("Cache-Control", "no-store");
});

// 足りないときに案内する権限名（Fine-grained PAT / Cloudflare API トークン）
const PERM = {
  codespaces: "Codespaces: Read",
  plan: "Plan: Read",
  actions: "Actions: Read（Repository permissions）",
  pulls: "Pull requests: Read（Repository permissions）",
  metadata: "Metadata: Read（Repository permissions）",
  builds: "Workers Builds Configuration: Read と Workers Scripts: Read",
  // 使用量は項目ごとに判定するので、ここは全体が取れなかったとき用
  analytics: "Account Analytics: Read",
  // トークン自体が拒否されたとき（権限ではなく再発行が必要）
  token: "トークンの再発行",
} as const;

const CF_SETTING = "CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID";

const PullsQuerySchema = z.object({ repos: z.string().optional() });
const DeleteSubscriptionSchema = z.object({ endpoint: z.string() });

/** プッシュ通知が未設定なら、本文を読む前に 503 を返す */
const requirePush = createMiddleware<AppEnv>(async (c, next) => {
  if (!pushEnabled(c.env)) {
    return c.json<ApiErrorBody>({ error: "プッシュ通知が未設定です" }, 503);
  }
  await next();
});

const routes = api
  .get("/dashboard", async (c) => {
    const user = await getUser(c.env);
    // TIMEZONE が不正なら、今月を使う項目（課金・Copilot）だけをエラーにする
    const period = () => currentPeriod(c.env.TIMEZONE);

    // 項目ごとに状態を返す（1つ失敗しても他のパネルは表示できる）
    const hasCf = workersConfigured(c.env);
    const [
      codespaces,
      billing,
      runs,
      copilot,
      usage,
      githubToken,
      cloudflareToken,
      serviceStatus,
    ] = await Promise.all([
      settle(() => listCodespaces(c.env), PERM.codespaces),
      settle(() => getBillingSummary(c.env, user.login, period()), PERM.plan),
      settle(() => listRecentRuns(c.env), PERM.actions),
      settle(() => getPremiumRequests(c.env, user.login, period()), PERM.plan),
      hasCf
        ? settle(() => getCloudflareUsage(c.env), PERM.analytics)
        : unconfigured<never>(CF_SETTING),
      // getUser の応答を使い回すので、GitHub への追加のリクエストはない
      settle(() => getGithubToken(c.env), PERM.token),
      hasCf
        ? settle(() => getCloudflareToken(c.env), PERM.token)
        : unconfigured<never>(CF_SETTING),
      // 公式ステータスページ。取れなくても空になるだけで、ダッシュボードは止めない
      getServiceStatus(),
    ]);

    return c.json<DashboardApiResponse>({
      user,
      github: { codespaces, billing, runs, copilot },
      cloudflare: { usage },
      tokens: { github: githubToken, cloudflare: cloudflareToken },
      serviceStatus,
      notifyAfterMin: numVar(c.env.NOTIFY_AFTER_MIN, 60),
      fetchedAt: new Date().toISOString(),
    });
  })

  // Workers Builds は Preview の数だけ API を呼ぶので、/dashboard とは別の Worker 呼び出しにして
  // サブリクエストの上限（Free は1回50）を分ける
  .get("/workers-builds", async (c) => {
    const builds = workersConfigured(c.env)
      ? await settle(() => getWorkersBuilds(c.env), PERM.builds)
      : unconfigured<never>(CF_SETTING);
    return c.json<WorkersBuildsResponse>({ builds });
  })

  // お気に入りリポジトリのオープンな PR（お気に入りは端末ごとなのでクエリで受け取る）
  .get(
    "/pulls",
    validator("query", (value, c) => {
      const parsed = PullsQuerySchema.safeParse(value);
      return parsed.success
        ? parsed.data
        : c.json({ error: "repos が不正です" } satisfies ApiErrorBody, 400);
    }),
    async (c) => {
      const repos = parseRepoList(c.req.valid("query").repos);
      const pulls = await settle(
        () => listPullRequests(c.env, repos),
        PERM.pulls,
      );
      return c.json<PullsResponse>({
        pulls,
        fetchedAt: new Date().toISOString(),
      });
    },
  )

  .get("/repos", async (c) => {
    const repos = await settle(() => listRepoCandidates(c.env), PERM.metadata);
    return c.json<RepoCandidatesResponse>({ repos });
  })

  .post("/codespaces/:name/stop", async (c) => {
    await stopCodespace(c.env, c.req.param("name"));
    return c.json({ ok: true });
  })

  // ── Web Push ──
  .get("/push/config", (c) => {
    const { env } = c;
    const enabled = pushEnabled(env);
    return c.json<PushConfigResponse>({
      enabled,
      publicKey: enabled ? env.VAPID_PUBLIC_KEY : null,
    });
  })

  .post(
    "/push/subscriptions",
    requirePush,
    validator("json", (value, c) => {
      try {
        return parseSubscription(value);
      } catch (error) {
        return c.json({ error: messageOf(error) } satisfies ApiErrorBody, 400);
      }
    }),
    async (c) => {
      await saveSubscription(c.env, c.req.valid("json"));
      return c.json({ ok: true }, 201);
    },
  )

  .delete(
    "/push/subscriptions",
    validator("json", (value, c) => {
      const parsed = DeleteSubscriptionSchema.safeParse(value);
      return parsed.success
        ? parsed.data
        : c.json({ error: "endpoint が必要です" } satisfies ApiErrorBody, 400);
    }),
    async (c) => {
      await deleteSubscription(c.env, c.req.valid("json").endpoint);
      return c.json({ ok: true });
    },
  )

  .post("/push/test", async (c) => {
    const result = await sendToAll(c.env, {
      title: "QuotaDash",
      body: "テスト通知です。この端末で通知を受け取れます。",
      url: "/",
      tag: "test",
    });
    return c.json(result);
  });

/** クライアント（hc）が型を読むためのルート定義 */
export type AppType = typeof routes;

api.notFound((c) => c.json<ApiErrorBody>({ error: "Not Found" }, 404));

api.onError((err, c) => {
  // validator の「壊れた JSON」など、Hono が返す 4xx
  if (err instanceof HTTPException) {
    return c.json<ApiErrorBody>({ error: err.message }, err.status);
  }
  if (err instanceof GithubError) {
    // GitHub の 401/403 はトークン設定の問題なので 502 で返し、Access のセッション切れと区別する
    const status = err.status === 400 ? 400 : 502;
    return c.json<ApiErrorBody>({ error: err.message }, status);
  }
  if (err instanceof CloudflareError) {
    return c.json<ApiErrorBody>({ error: err.message }, 502);
  }
  console.error(err);
  return c.json<ApiErrorBody>({ error: "Internal Server Error" }, 500);
});

export default {
  fetch: api.fetch,
  async scheduled(_controller, env, ctx) {
    // 片方が失敗しても、もう片方は最後まで動かす
    ctx.waitUntil(
      Promise.allSettled([
        checkForgottenCodespaces(env),
        checkTokenExpiry(env),
        checkServiceStatus(env),
      ]).then((results) => {
        for (const r of results) {
          if (r.status === "rejected") {
            console.error("scheduled task failed", r.reason);
          }
        }
      }),
    );
  },
} satisfies ExportedHandler<Env>;
