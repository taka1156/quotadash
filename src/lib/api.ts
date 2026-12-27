import { hc, parseResponse } from "hono/client";
import { z } from "zod";
import type { AppType } from "../../server/index";
import { CSRF_HEADER, CSRF_VALUE } from "../../shared/types";

// ブラウザは GitHub API を直接叩かない。自分の Worker(/api) が返す JSON だけを扱う。

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Cloudflare Access のセッションが切れたとき（ログイン画面へのリダイレクト） */
export class SessionExpiredError extends ApiError {
  constructor() {
    super(
      401,
      "セッションが切れました。再読み込みしてログインし直してください",
    );
  }
}

const ErrorBodySchema = z.object({ error: z.string() });

/** PushSubscription.toJSON() から、サーバーに送るフィールドだけを取り出す */
const SubscriptionSchema = z.object({
  endpoint: z.string(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
});

/** 失敗した応答は ApiError にして、成功した応答だけを返す */
const apiFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const res = await fetch(input, {
    ...init,
    credentials: "same-origin",
    // Access の期限切れはログイン画面への 302 になる。追従すると CORS エラーで原因が分からないので止める
    redirect: "manual",
  });

  if (res.type === "opaqueredirect" || res.status === 401) {
    throw new SessionExpiredError();
  }
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    const parsed = ErrorBodySchema.safeParse(body);
    throw new ApiError(
      res.status,
      parsed.success ? parsed.data.error : `HTTP ${res.status}`,
    );
  }
  return res;
};

const client = hc<AppType>("/", {
  fetch: apiFetch,
  headers: { [CSRF_HEADER]: CSRF_VALUE },
}).api;

export const api = {
  dashboard: async () => parseResponse(client.dashboard.$get()),
  workersBuilds: async () => parseResponse(client["workers-builds"].$get()),
  pulls: async (repos: string) =>
    parseResponse(client.pulls.$get({ query: { repos } })),
  repos: async () => parseResponse(client.repos.$get()),
  stopCodespace: async (name: string) => {
    await client.codespaces[":name"].stop.$post({
      param: { name: encodeURIComponent(name) },
    });
  },
  pushConfig: async () => parseResponse(client.push.config.$get()),
  subscribe: async (sub: unknown) => {
    await client.push.subscriptions.$post({
      json: SubscriptionSchema.parse(sub),
    });
  },
  unsubscribe: async (endpoint: string) => {
    await client.push.subscriptions.$delete({ json: { endpoint } });
  },
  sendTest: async () => {
    await client.push.test.$post();
  },
};
