import type { CodegenConfig } from "@graphql-codegen/cli";

// Cloudflare GraphQL のクエリの型を作る。スキーマは scripts/prune-cloudflare-schema.mjs で絞ったもの
const config: CodegenConfig = {
  schema: "server/gql/cloudflare.graphql",
  documents: ["server/lib/cloudflareUsage.ts"],
  ignoreNoDocuments: false,
  generates: {
    "server/gql/": {
      preset: "client",
      config: {
        documentMode: "string",
        // Cloudflare 独自のスカラーは JSON のままの型にする
        strictScalars: true,
        scalars: {
          string: "string",
          uint64: "number",
          float64: "number",
          Time: "string",
          Date: "string",
        },
      },
    },
  },
};

export default config;
