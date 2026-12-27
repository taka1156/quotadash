// cloudflare:workers の env に、このアプリのバインディングの型を付ける（vars はテストごとに渡す）
import type { Env as AppEnv } from "../env";

declare global {
  namespace Cloudflare {
    interface Env {
      KV: AppEnv["KV"];
      // Env には宣言があるが wrangler.jsonc で割り当てていないので、実際は undefined
      ASSETS: AppEnv["ASSETS"];
    }
  }
}
