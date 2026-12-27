import { env as workerEnv } from "cloudflare:workers";
import type { Env } from "../env";

/**
 * テスト用の env。KV は wrangler.jsonc の本物のバインディング（Miniflare）を使う。
 * vars（wrangler.jsonc の既定値）は引き継がず、テストごとに渡したものだけにする。
 * cloudflare:test の env を読むと main（server/index.ts）が vi.mock より先に読み込まれるので、
 * cloudflare:workers の env を使う
 */
export const fakeEnv = (p: Partial<Env> = {}): Env => ({
  GITHUB_TOKEN: "ghp_test",
  ASSETS: workerEnv.ASSETS,
  KV: workerEnv.KV,
  ...p,
});

/** KV にあるキーを全部（cursor をたどって）返す */
export const kvKeys = async (kv: KVNamespace) => {
  const names: Array<string> = [];
  let cursor: string | undefined;
  do {
    const page = await kv.list({ cursor });
    names.push(...page.keys.map((k) => k.name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return names;
};

/** VAPID 鍵がそろった（プッシュ通知が有効な）設定 */
export const PUSH_VARS = {
  VAPID_PUBLIC_KEY: "pub",
  VAPID_PRIVATE_JWK: '{"kty":"EC"}',
  VAPID_SUBJECT: "mailto:test@example.com",
} as const;

/** Response を JSON で作る */
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
