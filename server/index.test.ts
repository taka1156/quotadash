import {
  createExecutionContext,
  createScheduledController,
  waitOnExecutionContext,
} from "cloudflare:test";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { CSRF_HEADER, CSRF_VALUE } from "../shared/types";
import type { CloudflareUsage, DashboardApiResponse } from "../shared/types";
import type { Env } from "./env";
import worker from "./index";
import {
  CloudflareError,
  getCloudflareToken,
  getWorkersBuilds,
} from "./lib/cloudflare";
import { getCloudflareUsage } from "./lib/cloudflareUsage";
import {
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
import { listPullRequests, listRepoCandidates } from "./lib/pulls";
import { sendToAll } from "./lib/push";
import { getServiceStatus } from "./lib/serviceStatus";
import { checkServiceStatus } from "./lib/statusNotify";
import { checkTokenExpiry } from "./lib/tokenNotify";
import { fakeEnv, kvKeys, PUSH_VARS } from "./testing/fakeEnv";

// API を呼ぶ関数だけ差し替える（判定・検証の関数は本物を使う）
vi.mock(import("./lib/github"), async (importOriginal) => ({
  ...(await importOriginal()),
  getUser: vi.fn(),
  listCodespaces: vi.fn(),
  getBillingSummary: vi.fn(),
  getPremiumRequests: vi.fn(),
  getGithubToken: vi.fn(),
  listRecentRuns: vi.fn(),
  stopCodespace: vi.fn(),
}));
vi.mock(import("./lib/cloudflare"), async (importOriginal) => ({
  ...(await importOriginal()),
  getWorkersBuilds: vi.fn(),
  getCloudflareToken: vi.fn(),
}));
vi.mock("./lib/cloudflareUsage", () => ({ getCloudflareUsage: vi.fn() }));
vi.mock(import("./lib/pulls"), async (importOriginal) => ({
  ...(await importOriginal()),
  listPullRequests: vi.fn(),
  listRepoCandidates: vi.fn(),
}));
vi.mock("./lib/notify", () => ({ checkForgottenCodespaces: vi.fn() }));
vi.mock("./lib/tokenNotify", () => ({ checkTokenExpiry: vi.fn() }));
vi.mock("./lib/statusNotify", () => ({ checkServiceStatus: vi.fn() }));
vi.mock("./lib/serviceStatus", () => ({ getServiceStatus: vi.fn() }));
vi.mock(import("./lib/push"), async (importOriginal) => ({
  ...(await importOriginal()),
  sendToAll: vi.fn(),
}));

const NOW = new Date("2026-11-27T05:00:00Z");
const USER = {
  login: "me",
  name: null,
  avatar_url: "",
  html_url: "",
  plan: "pro",
};

/** Access の設定がない localhost として呼ぶ（Access の検証は access.test.ts で確かめる） */
const call = (
  path: string,
  init: Omit<RequestInit, "headers"> & {
    csrf?: boolean;
    headers?: Record<string, string>;
  } = {},
  env: Env = fakeEnv(),
) => {
  const { csrf = init.method !== undefined, ...rest } = init;
  return worker.fetch(
    new Request(`http://localhost${path}`, {
      ...rest,
      headers: {
        ...(csrf ? { [CSRF_HEADER]: CSRF_VALUE } : null),
        ...(rest.body ? { "Content-Type": "application/json" } : null),
        ...rest.headers,
      },
    }),
    env,
    createExecutionContext(),
  );
};

/** Cloudflare の使用量（中身はそのまま返すだけなので、どの項目も 0） */
const zero = { status: "ok", data: 0 } as const;
const USAGE: CloudflareUsage = {
  daily: {
    workersRequests: zero,
    workersAiNeurons: zero,
    d1RowsRead: zero,
    d1RowsWritten: zero,
    kvReads: zero,
    kvWrites: zero,
    kvDeletes: zero,
    kvLists: zero,
  },
  monthly: {
    r2StorageGb: zero,
    r2ClassA: zero,
    r2ClassB: zero,
    d1StorageGb: zero,
    kvStorageGb: zero,
  },
  dayStart: "",
  monthStart: "",
};

// Workers のランタイムでは console.error を読み直してもスパイが返らないので、スパイを変数で持つ
let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.resetAllMocks();
  vi.mocked(getUser).mockResolvedValue(USER);
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("共通", () => {
  it("Access の設定がなければローカル以外は拒否する", async () => {
    const res = await worker.fetch(
      new Request("https://dash.example.com/api/push/config"),
      fakeEnv(),
      createExecutionContext(),
    );
    expect(res.status).toBe(500);
  });

  it("応答はキャッシュさせず、セキュリティヘッダーを付ける", async () => {
    const res = await call("/api/push/config");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it.each(["POST", "DELETE"])(
    "%s は CSRF ヘッダーがなければ 403",
    async (method) => {
      const res = await call("/api/push/test", { method, csrf: false });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Forbidden" });
      expect(sendToAll).not.toHaveBeenCalled();
    },
  );

  it("CSRF ヘッダーの値が違っても 403", async () => {
    const res = await call("/api/push/test", {
      method: "POST",
      csrf: false,
      headers: { [CSRF_HEADER]: "XMLHttpRequest" },
    });
    expect(res.status).toBe(403);
  });

  it("知らないパスは JSON の 404", async () => {
    const res = await call("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not Found" });
  });
});

const mockAll = () => {
  vi.mocked(listCodespaces).mockResolvedValue([]);
  vi.mocked(getBillingSummary).mockResolvedValue({
    timePeriod: { year: 2026, month: 11 },
    usageItems: [],
  });
  vi.mocked(listRecentRuns).mockRejectedValue(new GithubError(403, "no"));
  vi.mocked(getPremiumRequests).mockRejectedValue(new Error("boom"));
  vi.mocked(getGithubToken).mockResolvedValue({
    expiresAt: "2026-12-03T00:00:00.000Z",
  });
  vi.mocked(getServiceStatus).mockResolvedValue({
    github: [
      { component: "Actions", status: "degraded_performance", incidents: [] },
    ],
    cloudflare: [],
  });
};

describe("GET /api/dashboard", () => {
  it("項目ごとに取得状態を返す（1つ失敗しても他は返す）", async () => {
    mockAll();
    const res = await call(
      "/api/dashboard",
      {},
      fakeEnv({ TIMEZONE: "UTC", NOTIFY_AFTER_MIN: "45" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      user: USER,
      github: {
        codespaces: { status: "ok", data: [] },
        billing: {
          status: "ok",
          data: { timePeriod: { year: 2026, month: 11 }, usageItems: [] },
        },
        runs: {
          status: "forbidden",
          permission: "Actions: Read（Repository permissions）",
          message: "no",
        },
        copilot: { status: "error", message: "boom" },
      },
      cloudflare: {
        usage: {
          status: "unconfigured",
          setting: "CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID",
        },
      },
      tokens: {
        github: {
          status: "ok",
          data: { expiresAt: "2026-12-03T00:00:00.000Z" },
        },
        cloudflare: {
          status: "unconfigured",
          setting: "CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID",
        },
      },
      serviceStatus: {
        github: [
          {
            component: "Actions",
            status: "degraded_performance",
            incidents: [],
          },
        ],
        cloudflare: [],
      },
      notifyAfterMin: 45,
      fetchedAt: NOW.toISOString(),
    });
    expect(getBillingSummary).toHaveBeenCalledWith(expect.anything(), "me", {
      year: 2026,
      month: 11,
    });
    expect(getWorkersBuilds).not.toHaveBeenCalled();
    expect(getCloudflareToken).not.toHaveBeenCalled();
  });

  it("Cloudflare が設定されていれば使用量も取る（Workers Builds は別の API）", async () => {
    mockAll();
    vi.mocked(getCloudflareUsage).mockResolvedValue(USAGE);
    vi.mocked(getCloudflareToken).mockRejectedValue(
      new CloudflareError(403, "Invalid API Token"),
    );
    const res = await call(
      "/api/dashboard",
      {},
      fakeEnv({ CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a" }),
    );
    const body = await res.json<DashboardApiResponse>();
    expect(body.tokens.cloudflare).toEqual({
      status: "forbidden",
      permission: "トークンの再発行",
      message: "Invalid API Token",
    });
    expect(body.cloudflare).not.toHaveProperty("builds");
    expect(getWorkersBuilds).not.toHaveBeenCalled();
    expect(body.cloudflare.usage.status).toBe("ok");
    expect(body.notifyAfterMin).toBe(60);
  });

  it.each(["Asia/Tokio", ""])(
    "TIMEZONE が不正（%s）でも、課金と Copilot だけをエラーにして他は返す",
    async (tz) => {
      mockAll();
      vi.mocked(getPremiumRequests).mockResolvedValue({
        timePeriod: { year: 2026, month: 11 },
        usageItems: [],
      });
      const res = await call("/api/dashboard", {}, fakeEnv({ TIMEZONE: tz }));
      expect(res.status).toBe(200);
      const body = await res.json<{
        github: Record<string, { status: string; message?: string }>;
      }>();
      expect(body.github.billing).toEqual({
        status: "error",
        message: expect.stringContaining("time zone"),
      });
      expect(body.github.copilot.status).toBe("error");
      expect(body.github.codespaces.status).toBe("ok");
      expect(getBillingSummary).not.toHaveBeenCalled();
      expect(getPremiumRequests).not.toHaveBeenCalled();
    },
  );

  it("ユーザーが取れなければ 502", async () => {
    vi.mocked(getUser).mockRejectedValue(new GithubError(401, "Bad creds"));
    const res = await call("/api/dashboard");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Bad creds" });
  });
});

describe("GET /api/workers-builds", () => {
  const cfEnv = fakeEnv({
    CLOUDFLARE_API_TOKEN: "t",
    CLOUDFLARE_ACCOUNT_ID: "a",
  });

  it("Cloudflare が未設定なら呼ばずに未設定を返す", async () => {
    const res = await call("/api/workers-builds");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      builds: {
        status: "unconfigured",
        setting: "CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID",
      },
    });
    expect(getWorkersBuilds).not.toHaveBeenCalled();
  });

  it("ビルドの集計を返す", async () => {
    const summary = {
      builds: [],
      workerCount: 0,
      usedMinutes: 0,
      period: { start: "s", end: "e" },
      detectedPlan: null,
      limitReached: false,
    };
    vi.mocked(getWorkersBuilds).mockResolvedValue(summary);
    const res = await call("/api/workers-builds", {}, cfEnv);
    expect(await res.json()).toEqual({
      builds: { status: "ok", data: summary },
    });
  });

  it("権限不足は足りない権限名を添える", async () => {
    vi.mocked(getWorkersBuilds).mockRejectedValue(
      new CloudflareError(403, "denied"),
    );
    const res = await call("/api/workers-builds", {}, cfEnv);
    expect(await res.json()).toEqual({
      builds: {
        status: "forbidden",
        permission: expect.stringContaining("Workers Builds Configuration"),
        message: "denied",
      },
    });
  });
});

describe("GET /api/pulls", () => {
  it("クエリのリポジトリを検証して渡し、取得状態を返す", async () => {
    vi.mocked(listPullRequests).mockResolvedValue([]);
    const res = await call(
      `/api/pulls?repos=${encodeURIComponent("me/app,https://github.com/org/lib")}`,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      pulls: { status: "ok", data: [] },
      fetchedAt: NOW.toISOString(),
    });
    expect(listPullRequests).toHaveBeenCalledWith(expect.anything(), [
      "me/app",
      "org/lib",
    ]);
  });

  it("権限が足りなければ Pull requests の権限名を添える", async () => {
    vi.mocked(listPullRequests).mockRejectedValue(new GithubError(403, "no"));
    const res = await call("/api/pulls?repos=me/app");
    expect((await res.json<{ pulls: unknown }>()).pulls).toEqual({
      status: "forbidden",
      permission: "Pull requests: Read（Repository permissions）",
      message: "no",
    });
  });

  it("repos が複数あれば 400", async () => {
    const res = await call("/api/pulls?repos=me/a&repos=me/b");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "repos が不正です" });
  });

  it("不正なリポジトリ名は呼ばずに 400", async () => {
    const res = await call("/api/pulls?repos=bad%20name");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "リポジトリ名が不正です: bad name",
    });
    expect(listPullRequests).not.toHaveBeenCalled();
  });
});

describe("GET /api/repos", () => {
  it("登録の候補を取得状態つきで返す", async () => {
    vi.mocked(listRepoCandidates).mockResolvedValue(["me/app"]);
    const res = await call("/api/repos");
    expect(await res.json()).toEqual({
      repos: { status: "ok", data: ["me/app"] },
    });
  });

  it("取れなければ Metadata の権限名を添える", async () => {
    vi.mocked(listRepoCandidates).mockRejectedValue(new GithubError(401, "x"));
    const res = await call("/api/repos");
    expect(await res.json()).toEqual({
      repos: {
        status: "forbidden",
        permission: "Metadata: Read（Repository permissions）",
        message: "x",
      },
    });
  });
});

describe("POST /api/codespaces/:name/stop", () => {
  it("停止する", async () => {
    const res = await call("/api/codespaces/my-cs/stop", { method: "POST" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(stopCodespace).toHaveBeenCalledWith(expect.anything(), "my-cs");
  });

  it("名前が不正なら 400 のまま返す", async () => {
    vi.mocked(stopCodespace).mockRejectedValue(new GithubError(400, "不正"));
    const res = await call("/api/codespaces/x/stop", { method: "POST" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "不正" });
  });
});

describe("エラー処理", () => {
  it("Cloudflare のエラーは 502", async () => {
    vi.mocked(getUser).mockRejectedValue(new CloudflareError(500, "cf down"));
    const res = await call("/api/dashboard");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "cf down" });
  });

  it("想定外のエラーは中身を出さずに 500", async () => {
    vi.mocked(getUser).mockRejectedValue(new Error("secret detail"));
    const res = await call("/api/dashboard");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal Server Error" });
    expect(consoleError).toHaveBeenCalled();
  });
});

describe("Web Push", () => {
  const sub = {
    endpoint: "https://push.example.com/abc",
    keys: { p256dh: "p", auth: "a" },
  };

  it("未設定なら無効と返し、公開鍵は出さない", async () => {
    const res = await call(
      "/api/push/config",
      {},
      fakeEnv({ VAPID_PUBLIC_KEY: "pub" }),
    );
    expect(await res.json()).toEqual({ enabled: false, publicKey: null });
  });

  it("設定済みなら公開鍵を返す", async () => {
    const res = await call("/api/push/config", {}, fakeEnv(PUSH_VARS));
    expect(await res.json()).toEqual({ enabled: true, publicKey: "pub" });
  });

  it("未設定なら購読を受け付けない", async () => {
    const res = await call("/api/push/subscriptions", {
      method: "POST",
      body: JSON.stringify(sub),
    });
    expect(res.status).toBe(503);
  });

  it("購読を保存し、同じ endpoint で削除できる", async () => {
    const env = fakeEnv(PUSH_VARS);
    const res = await call(
      "/api/push/subscriptions",
      { method: "POST", body: JSON.stringify({ ...sub, extra: 1 }) },
      env,
    );
    expect(res.status).toBe(201);
    const keys = await kvKeys(env.KV);
    expect(await Promise.all(keys.map((k) => env.KV.get(k)))).toEqual([
      JSON.stringify(sub),
    ]);

    const del = await call(
      "/api/push/subscriptions",
      { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) },
      env,
    );
    expect(del.status).toBe(200);
    expect(await kvKeys(env.KV)).toEqual([]);
  });

  it("不正な購読情報は 400", async () => {
    const res = await call(
      "/api/push/subscriptions",
      { method: "POST", body: JSON.stringify({ endpoint: "http://x" }) },
      fakeEnv(PUSH_VARS),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "購読情報が不正です" });
  });

  it("壊れた JSON は登録も削除も 400", async () => {
    const post = await call(
      "/api/push/subscriptions",
      { method: "POST", body: "{" },
      fakeEnv(PUSH_VARS),
    );
    expect(post.status).toBe(400);
    expect(await post.json()).toEqual({
      error: "Malformed JSON in request body",
    });
    const del = await call("/api/push/subscriptions", {
      method: "DELETE",
      body: "{",
    });
    expect(del.status).toBe(400);
  });

  it("削除は endpoint が必要", async () => {
    const res = await call("/api/push/subscriptions", {
      method: "DELETE",
      body: JSON.stringify({ endpoint: 1 }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "endpoint が必要です" });
  });

  it("テスト通知を送って結果を返す", async () => {
    vi.mocked(sendToAll).mockResolvedValue({ sent: 2, failed: 0, removed: 1 });
    const res = await call("/api/push/test", { method: "POST" });
    expect(await res.json()).toEqual({ sent: 2, failed: 0, removed: 1 });
    expect(sendToAll).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ tag: "test", url: "/" }),
    );
  });
});

const run = async () => {
  const env = fakeEnv();
  const ctx = createExecutionContext();
  const waitUntil = vi.spyOn(ctx, "waitUntil");
  await worker.scheduled(
    createScheduledController({ cron: "*/15 * * * *" }),
    env,
    ctx,
  );
  expect(waitUntil).toHaveBeenCalledTimes(1);
  await waitOnExecutionContext(ctx);
  return env;
};

describe("scheduled", () => {
  it("消し忘れとトークンの期限の確認を waitUntil で走らせる", async () => {
    vi.mocked(checkForgottenCodespaces).mockResolvedValue();
    vi.mocked(checkTokenExpiry).mockResolvedValue();
    vi.mocked(checkServiceStatus).mockResolvedValue();
    const env = await run();
    expect(checkForgottenCodespaces).toHaveBeenCalledWith(env);
    expect(checkTokenExpiry).toHaveBeenCalledWith(env);
    expect(checkServiceStatus).toHaveBeenCalledWith(env);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("片方が失敗しても、もう片方は動かしてエラーを記録する", async () => {
    vi.mocked(checkForgottenCodespaces).mockRejectedValue(new Error("boom"));
    vi.mocked(checkTokenExpiry).mockResolvedValue();
    vi.mocked(checkServiceStatus).mockResolvedValue();
    await run();
    expect(checkTokenExpiry).toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      "scheduled task failed",
      new Error("boom"),
    );
  });
});
