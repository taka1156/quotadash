import { env } from "cloudflare:workers";
import { afterEach } from "vite-plus/test";
import { kvKeys } from "./fakeEnv";

// KV は同じファイルのテストで共有されるので、テストごとに空にする
afterEach(async () => {
  await Promise.all((await kvKeys(env.KV)).map((k) => env.KV.delete(k)));
});
