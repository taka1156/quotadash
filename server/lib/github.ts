import { z } from "zod";
import type {
  BillingUsageItem,
  BillingUsageSummary,
  Codespace,
  GithubUser,
  PremiumRequestItem,
  PremiumRequestUsage,
  TokenInfo,
  WorkflowRun,
} from "../../shared/types";
import type { Env } from "../env";
import {
  AiCreditUsageSchema,
  BillingReportSchema,
  BillingSummarySchema,
  CodespacesSchema,
  PublicReposSchema,
  UserReposSchema,
  UserSchema,
  WorkflowRunsSchema,
} from "./githubSchemas";

export class GithubError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail?: string,
  ) {
    super(message);
  }
}

/** 応答の本文を読む前の Response を返す（ヘッダーを読みたいとき用） */
const ghResponse = async (
  env: Env,
  path: string,
  init: RequestInit = {},
): Promise<Response> => {
  if (!env.GITHUB_TOKEN) {
    throw new GithubError(500, "GITHUB_TOKEN が設定されていません");
  }
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      // User-Agent がないと GitHub に拒否される
      "User-Agent": "codespacedash",
    },
  });
  if (!res.ok) {
    let message = `GitHub API ${res.status}`;
    try {
      const body = await res.json<{ message?: string }>();
      if (body.message) {
        message += `: ${body.message}`;
      }
    } catch {
      // 本文が JSON でなければ、ステータスコードだけのメッセージにする
    }
    throw new GithubError(res.status, message);
  }
  return res;
};

/** 応答の本文を schema で確かめて返す。形が違えば 502 にする */
export const ghJson = async <S extends z.ZodType>(
  env: Env,
  path: string,
  schema: S,
  init?: RequestInit,
): Promise<z.output<S>> => {
  const res = await ghResponse(env, path, init);
  const parsed = schema.safeParse(await res.json<unknown>());
  if (!parsed.success) {
    throw new GithubError(
      502,
      `GitHub API の応答の形が違います: ${path.split("?")[0]}`,
      z.prettifyError(parsed.error),
    );
  }
  return parsed.data;
};

// ── ここから下はレスポンスを必要なフィールドだけに絞って返す ──

// login はトークンで固定なので isolate 内でキャッシュ。
// トークンの期限も同じ応答のヘッダーに入っているので一緒に持つ
let cachedUser: {
  user: GithubUser;
  tokenExpiration: string | null;
  at: number;
} | null = null;

const loadUser = async (env: Env) => {
  if (cachedUser && Date.now() - cachedUser.at < 10 * 60_000) {
    return cachedUser;
  }
  const res = await ghResponse(env, "/user");
  const parsed = UserSchema.safeParse(await res.json<unknown>());
  if (!parsed.success) {
    throw new GithubError(502, "GitHub API の応答の形が違います: /user");
  }
  const u = parsed.data;
  cachedUser = {
    user: {
      login: u.login,
      name: u.name,
      avatar_url: u.avatar_url,
      html_url: u.html_url,
      plan: u.plan?.name ?? null,
    },
    // Fine-grained PAT・期限つきの classic PAT のときだけ付く（無期限なら付かない）
    tokenExpiration: res.headers.get("github-authentication-token-expiration"),
    at: Date.now(),
  };
  return cachedUser;
};

export const getUser = async (env: Env): Promise<GithubUser> =>
  (await loadUser(env)).user;

const EXPIRATION =
  /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) (UTC|[+-]\d{2}:?\d{2})$/;

/**
 * GitHub-Authentication-Token-Expiration（例: "2026-12-03 00:00:00 UTC"）を ISO 8601 にする。
 * ヘッダーがなければ無期限として null
 */
export const parseTokenExpiration = (raw: string | null): string | null => {
  if (raw === null) {
    return null;
  }
  const m = EXPIRATION.exec(raw.trim());
  const time = m
    ? Date.parse(`${m[1]}T${m[2]}${m[3] === "UTC" ? "Z" : m[3]}`)
    : Number.NaN;
  if (Number.isNaN(time)) {
    throw new GithubError(502, `トークンの期限を読み取れません: ${raw}`);
  }
  return new Date(time).toISOString();
};

/** GITHUB_TOKEN の期限。getUser と同じ応答を使うので、追加のリクエストはしない */
export const getGithubToken = async (env: Env): Promise<TokenInfo> => ({
  expiresAt: parseTokenExpiration((await loadUser(env)).tokenExpiration),
});

export const listCodespaces = async (env: Env): Promise<Array<Codespace>> => {
  const all: Array<z.output<typeof CodespacesSchema>["codespaces"][number]> =
    [];
  for (let page = 1; page <= 10; page++) {
    const res = await ghJson(
      env,
      `/user/codespaces?per_page=100&page=${page}`,
      CodespacesSchema,
    );
    all.push(...res.codespaces);
    if (all.length >= res.total_count || res.codespaces.length === 0) {
      break;
    }
  }
  return all.map((c) => ({
    id: c.id,
    name: c.name,
    display_name: c.display_name ?? null,
    state: c.state,
    machine: c.machine
      ? {
          name: c.machine.name,
          display_name: c.machine.display_name,
          cpus: c.machine.cpus,
          memory_in_bytes: c.machine.memory_in_bytes,
          storage_in_bytes: c.machine.storage_in_bytes,
        }
      : null,
    repository: {
      full_name: c.repository.full_name,
      html_url: c.repository.html_url,
    },
    created_at: c.created_at,
    last_used_at: c.last_used_at,
    location: c.location,
    retention_expires_at: c.retention_expires_at ?? null,
    idle_timeout_minutes: c.idle_timeout_minutes ?? null,
    web_url: c.web_url,
    has_unpushed_changes: Boolean(
      c.git_status?.has_uncommitted_changes ||
      c.git_status?.has_unpushed_changes,
    ),
  }));
};

const CODESPACE_NAME = /^[A-Za-z0-9-]{1,100}$/;

export const stopCodespace = async (env: Env, name: string) => {
  if (!CODESPACE_NAME.test(name)) {
    throw new GithubError(400, "Codespace名が不正です");
  }
  await ghResponse(env, `/user/codespaces/${name}/stop`, { method: "POST" });
};

/** タイムゾーン基準の「今月」 */
export const currentPeriod = (timeZone = "Asia/Tokyo") => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
  }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month") };
};

const pickItem = (i: BillingUsageItem): BillingUsageItem => ({
  product: i.product,
  sku: i.sku,
  unitType: i.unitType,
  pricePerUnit: i.pricePerUnit,
  grossQuantity: i.grossQuantity,
  grossAmount: i.grossAmount,
  discountQuantity: i.discountQuantity,
  discountAmount: i.discountAmount,
  netQuantity: i.netQuantity,
  netAmount: i.netAmount,
});

export const getBillingSummary = async (
  env: Env,
  login: string,
  period: { year: number; month: number },
): Promise<BillingUsageSummary> => {
  const params = new URLSearchParams({
    year: String(period.year),
    month: String(period.month),
  });
  const res = await ghJson(
    env,
    `/users/${encodeURIComponent(login)}/settings/billing/usage/summary?${params.toString()}`,
    BillingSummarySchema,
  );
  const summary = {
    timePeriod: res.timePeriod,
    usageItems: (res.usageItems ?? []).map(pickItem),
  };
  return withoutPublicActions(env, login, params, summary);
};

// ── Actions：公開リポジトリの実行時間を除く ──
// summary では公開リポジトリの分も gross に入り、割引（discount）で相殺されている。
// 無料枠の割引と区別できないので、リポジトリ名付きの明細から公開リポジトリの分を除いて集計し直す。

const isActionsMinutes = (i: { product: string; unitType: string }) =>
  i.product.toLowerCase() === "actions" && i.unitType === "minutes";

const PUBLIC_REPOS_PAGE = 100;

/** 自分の公開リポジトリ名（小文字）。/users/{login}/repos は公開分だけを返す */
const listPublicRepos = async (env: Env, login: string) => {
  const names = new Set<string>();
  for (let page = 1; page <= 10; page++) {
    const repos = await ghJson(
      env,
      `/users/${encodeURIComponent(login)}/repos?type=owner&per_page=${PUBLIC_REPOS_PAGE}&page=${page}`,
      PublicReposSchema,
    );
    for (const r of repos) {
      names.add(r.full_name.toLowerCase());
    }
    if (repos.length < PUBLIC_REPOS_PAGE) {
      break;
    }
  }
  return names;
};

/** ログ用。応答の形が違ったときは zod の失敗箇所も付ける */
const detailOf = (error: unknown) =>
  error instanceof GithubError && error.detail
    ? `${error.message}\n${error.detail}`
    : String(error);

export const withoutPublicActions = async (
  env: Env,
  login: string,
  params: URLSearchParams,
  summary: BillingUsageSummary,
): Promise<BillingUsageSummary> => {
  if (!summary.usageItems.some(isActionsMinutes)) {
    return summary;
  }
  try {
    const [report, publicRepos] = await Promise.all([
      ghJson(
        env,
        `/users/${encodeURIComponent(login)}/settings/billing/usage?${params.toString()}`,
        BillingReportSchema,
      ),
      listPublicRepos(env, login),
    ]);

    const bySku = new Map<string, BillingUsageItem>();
    for (const i of report.usageItems ?? []) {
      // 課金された分（公開リポジトリの larger runner など）は残す
      const freePublic =
        i.netAmount === 0 &&
        publicRepos.has((i.repositoryName ?? "").toLowerCase());
      if (!isActionsMinutes(i) || freePublic) {
        continue;
      }
      const cur = bySku.get(i.sku) ?? {
        product: i.product,
        sku: i.sku,
        unitType: i.unitType,
        pricePerUnit: i.pricePerUnit,
        grossQuantity: 0,
        grossAmount: 0,
        discountQuantity: 0,
        discountAmount: 0,
        netQuantity: 0,
        netAmount: 0,
      };
      const discountRatio =
        i.grossAmount > 0 ? i.discountAmount / i.grossAmount : 0;
      cur.grossQuantity += i.quantity;
      cur.grossAmount += i.grossAmount;
      cur.discountQuantity += i.quantity * discountRatio;
      cur.discountAmount += i.discountAmount;
      cur.netQuantity += i.quantity * (1 - discountRatio);
      cur.netAmount += i.netAmount;
      bySku.set(i.sku, cur);
    }

    return {
      ...summary,
      usageItems: [
        ...summary.usageItems.filter((i) => !isActionsMinutes(i)),
        ...bySku.values(),
      ],
    };
  } catch (error) {
    // 明細が取れなければ summary のまま（公開分も含むので多めに出る＝安全側）
    console.warn("actions usage report failed", detailOf(error));
    return summary;
  }
};

export const getPremiumRequests = async (
  env: Env,
  login: string,
  period: { year: number; month: number },
): Promise<PremiumRequestUsage> => {
  const params = new URLSearchParams({
    year: String(period.year),
    month: String(period.month),
  });
  const res = await ghJson(
    env,
    `/users/${encodeURIComponent(login)}/settings/billing/ai_credit/usage?${params.toString()}`,
    AiCreditUsageSchema,
  );
  return {
    timePeriod: res.timePeriod,
    usageItems: (res.usageItems ?? []).map((i): PremiumRequestItem => ({
      ...pickItem(i),
      model: i.model,
    })),
  };
};

// ── Actions 実行履歴 ──

type RawRepo = z.output<typeof UserReposSchema>[number];
type RawRun = z.output<typeof WorkflowRunsSchema>["workflow_runs"][number];

const RUNS_REPO_LIMIT = 15;
const RUNS_PER_REPO = 5;
/** private / public それぞれの件数（タブで切り替えて表示する） */
const RUNS_LIMIT = 10;
const RUNS_CACHE_SEC = 60;

const toRun = (repo: RawRepo, r: RawRun): WorkflowRun => ({
  id: r.id,
  repo: repo.full_name,
  private: repo.private,
  workflowName: r.name ?? "workflow",
  title: r.display_title,
  branch: r.head_branch,
  event: r.event,
  status: r.status,
  conclusion: r.conclusion,
  runNumber: r.run_number,
  createdAt: r.created_at,
  startedAt: r.run_started_at ?? null,
  updatedAt: r.updated_at,
  htmlUrl: r.html_url,
});

const fetchRecentRuns = async (env: Env): Promise<Array<WorkflowRun>> => {
  // 最近 push された自分のリポジトリ上位から集める（API に「全リポジトリの実行履歴」はない）
  const repos = (
    await ghJson(
      env,
      `/user/repos?affiliation=owner&sort=pushed&direction=desc&per_page=${RUNS_REPO_LIMIT + 5}`,
      UserReposSchema,
    )
  )
    .filter((r) => !r.archived && !r.disabled)
    .slice(0, RUNS_REPO_LIMIT);

  const results = await Promise.allSettled(
    repos.map(async (repo) => {
      const res = await ghJson(
        env,
        `/repos/${repo.full_name}/actions/runs?per_page=${RUNS_PER_REPO}&exclude_pull_requests=true`,
        WorkflowRunsSchema,
      );
      return res.workflow_runs.map((r) => toRun(repo, r));
    }),
  );

  const failures = results.filter(
    (r): r is PromiseRejectedResult => r.status === "rejected",
  );
  // 全リポジトリで失敗したら権限不足とみなしてエラーにする（一部だけなら無視）
  if (repos.length > 0 && failures.length === repos.length) {
    const reason: unknown = failures[0].reason;
    throw reason instanceof GithubError && reason.status === 403
      ? new GithubError(
          403,
          "Actions の履歴を取得できません。GITHUB_TOKEN に Actions (read) 権限が必要です",
        )
      : reason;
  }

  const sorted = results
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  // 片方に偏っても、もう片方のタブが空にならないよう種類ごとに上限を取る（順序は新しい順のまま）
  const priv = sorted.filter((r) => r.private).slice(0, RUNS_LIMIT);
  const pub = sorted.filter((r) => !r.private).slice(0, RUNS_LIMIT);
  const keep = new Set([...priv, ...pub]);
  return sorted.filter((r) => keep.has(r));
};

// workers.dev では Cache API が効かないので isolate 内のメモリにも持つ
let runsMemo: { runs: Array<WorkflowRun>; at: number } | null = null;

/** 十数回の API 呼び出しになるので1分キャッシュ（メモリ → エッジキャッシュ → GitHub） */
export const listRecentRuns = async (env: Env): Promise<Array<WorkflowRun>> => {
  if (runsMemo && Date.now() - runsMemo.at < RUNS_CACHE_SEC * 1000) {
    return runsMemo.runs;
  }
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request("https://codespacedash.internal/actions-runs");
  const hit = cache ? await cache.match(key) : undefined;
  if (hit) {
    const runs = await hit.json<Array<WorkflowRun>>();
    runsMemo = { runs, at: Date.now() };
    return runs;
  }
  const runs = await fetchRecentRuns(env);
  runsMemo = { runs, at: Date.now() };
  await cache?.put(
    key,
    new Response(JSON.stringify(runs), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `max-age=${RUNS_CACHE_SEC}`,
      },
    }),
  );
  return runs;
};
