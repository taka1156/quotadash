import type { CloudflareUsage } from "../../shared/types";
import type { Env } from "../env";
import { graphql } from "../gql";
import type {
  KvUsageQuery,
  R2OperationsUsageQuery,
  TypedDocumentString,
} from "../gql/graphql";
import { CloudflareError } from "./cloudflare";
import { settle } from "./section";

/** 足りないときに案内する権限名（ユーザー単位の Cloudflare API トークン） */
export const ANALYTICS_PERMISSION = "Account Analytics: Read";

// ── 期間 ──

export interface UsagePeriods {
  /** UTC の今日 00:00（日次の無料枠のリセット時刻） */
  dayStart: string;
  /** UTC の今日（YYYY-MM-DD）。date で絞るデータセット用 */
  today: string;
  /** UTC の昨日。ストレージは日に1回程度しか記録されないので昨日から見る */
  yesterday: string;
  /** UTC の今月1日 00:00（R2 の操作回数の集計開始） */
  monthStart: string;
  now: string;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export const usagePeriods = (now: Date): UsagePeriods => {
  const day = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const yesterday = new Date(day.getTime() - 86_400_000);
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return {
    dayStart: day.toISOString(),
    today: ymd(day),
    yesterday: ymd(yesterday),
    monthStart: month.toISOString(),
    now: now.toISOString(),
  };
};

// ── R2 の操作の分類 ──

// https://developers.cloudflare.com/r2/pricing/
const CLASS_A = new Set([
  "ListBuckets",
  "PutBucket",
  "ListObjects",
  "PutObject",
  "CopyObject",
  "CompleteMultipartUpload",
  "CreateMultipartUpload",
  "LifecycleStorageTierTransition",
  "ListMultipartUploads",
  "UploadPart",
  "UploadPartCopy",
  "ListParts",
  "PutBucketEncryption",
  "PutBucketCors",
  "PutBucketLifecycleConfiguration",
]);
const CLASS_B = new Set([
  "HeadBucket",
  "HeadObject",
  "GetObject",
  "UsageSummary",
  "GetBucketEncryption",
  "GetBucketLocation",
  "GetBucketCors",
  "GetBucketLifecycleConfiguration",
]);

/** R2 の操作が Class A / B / 無料（削除など）のどれか。一覧にない操作は名前から推定する */
export const r2OperationClass = (actionType: string): "A" | "B" | "free" => {
  if (CLASS_A.has(actionType)) {
    return "A";
  }
  if (CLASS_B.has(actionType)) {
    return "B";
  }
  if (/^(Delete|Abort)/.test(actionType)) {
    return "free";
  }
  if (/^(Get|Head)/.test(actionType)) {
    return "B";
  }
  // Put / List / Create / Copy / Upload / Complete など状態を変える操作
  return "A";
};

// ── 集計 ──

const GB = 1024 ** 3;

/** 数でない値（欠けた値・NaN）は 0 として数える */
const num = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

/** 行ごとの値を合計する（データセットは条件しだいで複数行に分かれて返る） */
export const sumRows = <R>(
  rows: Array<R> | null | undefined,
  pick: (r: R) => number | null | undefined,
) => (rows ?? []).reduce((s, r) => s + num(pick(r)), 0);

/**
 * 時系列のストレージ量を、キー（バケット・DB）ごとの最新値で合計する。
 * 同じバケットを日ごとに足すと二重に数えてしまうため
 */
export const latestPerKey = <R>(
  rows: Array<R> | null | undefined,
  key: (r: R) => string,
  time: (r: R) => string,
  value: (r: R) => number | null | undefined,
) => {
  const latest = new Map<string, { t: string; v: number }>();
  for (const r of rows ?? []) {
    const k = key(r);
    const t = time(r);
    const prev = latest.get(k);
    if (!prev || t > prev.t) {
      latest.set(k, { t, v: num(value(r)) });
    }
  }
  let total = 0;
  for (const { v } of latest.values()) {
    total += v;
  }
  return total;
};

// ── GraphQL ──

interface GqlError {
  message?: string;
  extensions?: { code?: string };
}

/** 権限不足のエラーか（GraphQL は権限がなくても HTTP 200 で errors に入れて返すことがある） */
export const isAuthzError = (e: GqlError) =>
  /authz|unauthori[sz]ed|forbidden/i.test(e.extensions?.code ?? "") ||
  /not authori[sz]ed|unauthori[sz]ed|permission|forbidden|access denied/i.test(
    e.message ?? "",
  );

/** accounts を返すクエリの結果。中身の型は graphql-codegen が作る */
type AccountsResult = {
  viewer: { accounts: ReadonlyArray<object> } | null;
};

/** クエリの結果のうち accounts[0] の型 */
type AccountOf<R extends AccountsResult> = NonNullable<
  R["viewer"]
>["accounts"][number];

/** GraphQL の応答（data は errors があると null になることがある） */
interface GqlResponse<R> {
  data?: R | null;
  errors?: Array<GqlError> | null;
}

/** 1つのクエリを投げて、accounts[0] の中身を返す。accountTag はここで付ける */
export type Gql = <R extends AccountsResult, V extends { accountTag: string }>(
  query: TypedDocumentString<R, V>,
  variables: Omit<V, "accountTag">,
) => Promise<AccountOf<R>>;

export const createGql =
  (env: Env): Gql =>
  async <R extends AccountsResult, V extends { accountTag: string }>(
    query: TypedDocumentString<R, V>,
    variables: Omit<V, "accountTag">,
  ) => {
    const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
        "Content-Type": "application/json",
        "User-Agent": "codespacedash",
      },
      body: JSON.stringify({
        query: query.toString(),
        variables: { accountTag: env.CLOUDFLARE_ACCOUNT_ID, ...variables },
      }),
    });
    return parseGqlResponse(
      res.status,
      await res.json<GqlResponse<R>>().catch(() => null),
    );
  };

/** GraphQL の応答から accounts[0] を取り出す。エラーは権限不足（403）とそれ以外に分ける */
export const parseGqlResponse = <R extends AccountsResult>(
  status: number,
  body: GqlResponse<R> | null,
): AccountOf<R> => {
  const errors = body?.errors ?? [];
  if (status === 401 || status === 403 || errors.some(isAuthzError)) {
    throw new CloudflareError(
      403,
      `Cloudflare GraphQL ${status}: ${errors[0]?.message ?? "権限がありません"}`,
    );
  }
  if (status >= 400 || errors.length > 0) {
    throw new CloudflareError(
      502,
      `Cloudflare GraphQL ${status}: ${errors[0]?.message ?? "応答が不正です"}`,
    );
  }
  const account = body?.data?.viewer?.accounts?.[0];
  if (!account) {
    throw new CloudflareError(
      403,
      "Cloudflare GraphQL: アカウントが見つかりません（CLOUDFLARE_ACCOUNT_ID とトークンの対象アカウントを確認してください）",
    );
  }
  return account;
};

// 1項目ずつ別のクエリにする。フィールド名の間違いや権限不足は、その項目だけの失敗にしたいため
const Q = {
  workers: graphql(`
    query WorkersUsage($accountTag: string!, $start: Time!, $end: Time!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          rows: workersInvocationsAdaptive(
            limit: 10000
            filter: { datetime_geq: $start, datetime_lt: $end }
          ) {
            sum {
              requests
            }
          }
        }
      }
    }
  `),
  ai: graphql(`
    query AiUsage($accountTag: string!, $start: Time!, $end: Time!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          rows: aiInferenceAdaptiveGroups(
            limit: 10000
            filter: { datetime_geq: $start, datetime_lt: $end }
          ) {
            sum {
              totalNeurons
            }
          }
        }
      }
    }
  `),
  d1: graphql(`
    query D1Usage($accountTag: string!, $today: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          rows: d1AnalyticsAdaptiveGroups(
            limit: 10000
            filter: { date_geq: $today, date_leq: $today }
          ) {
            sum {
              rowsRead
              rowsWritten
            }
          }
        }
      }
    }
  `),
  kv: graphql(`
    query KvUsage($accountTag: string!, $today: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          rows: kvOperationsAdaptiveGroups(
            limit: 10000
            filter: { date_geq: $today, date_leq: $today }
          ) {
            sum {
              requests
            }
            dimensions {
              actionType
            }
          }
        }
      }
    }
  `),
  r2Ops: graphql(`
    query R2OperationsUsage($accountTag: string!, $start: Time!, $end: Time!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          rows: r2OperationsAdaptiveGroups(
            limit: 10000
            filter: { datetime_geq: $start, datetime_lt: $end }
          ) {
            sum {
              requests
            }
            dimensions {
              actionType
            }
          }
        }
      }
    }
  `),
  r2Storage: graphql(`
    query R2StorageUsage($accountTag: string!, $start: Time!, $end: Time!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          rows: r2StorageAdaptiveGroups(
            limit: 10000
            filter: { datetime_geq: $start, datetime_lt: $end }
            orderBy: [datetime_DESC]
          ) {
            max {
              payloadSize
              metadataSize
            }
            dimensions {
              datetime
              bucketName
            }
          }
        }
      }
    }
  `),
  kvStorage: graphql(`
    query KvStorageUsage($accountTag: string!, $from: Date!, $to: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          rows: kvStorageAdaptiveGroups(
            limit: 10000
            filter: { date_geq: $from, date_leq: $to }
          ) {
            max {
              byteCount
            }
            dimensions {
              date
              namespaceId
            }
          }
        }
      }
    }
  `),
  d1Storage: graphql(`
    query D1StorageUsage($accountTag: string!, $from: Date!, $to: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          rows: d1StorageAdaptiveGroups(
            limit: 10000
            filter: { date_geq: $from, date_leq: $to }
          ) {
            max {
              databaseSizeBytes
            }
            dimensions {
              date
              databaseId
            }
          }
        }
      }
    }
  `),
};

// 行の型（クエリごとに codegen が作った型から取る）
type Rows<R extends AccountsResult> =
  AccountOf<R> extends { rows: infer T } ? T : never;

// 型では rows は必ずあるが、欠けた応答（{} など）でも 0 として数えたいので空にする
const rowsOf = <T>(account: { rows?: Array<T> | null }) => account.rows ?? [];

const kvCount = (rows: Rows<KvUsageQuery>, action: string) =>
  sumRows(
    rows.filter((r) => r.dimensions?.actionType === action),
    (r) => r.sum?.requests,
  );

const r2Count = (rows: Rows<R2OperationsUsageQuery>, cls: "A" | "B") =>
  sumRows(
    rows.filter(
      (r) => r2OperationClass(r.dimensions?.actionType ?? "") === cls,
    ),
    (r) => r.sum?.requests,
  );

const item = (f: () => Promise<number>) => settle(f, ANALYTICS_PERMISSION);

/** 無料枠の使用量を項目ごとに取る。1項目が失敗しても他の項目は返す */
export const fetchCloudflareUsage = async (
  gql: Gql,
  now = new Date(),
): Promise<CloudflareUsage> => {
  const p = usagePeriods(now);
  const today = { start: p.dayStart, end: p.now };
  const month = { start: p.monthStart, end: p.now };
  // ストレージは記録の間隔が空くので、直近2日から各バケットの最新値を取る
  const recent = {
    start: new Date(now.getTime() - 2 * 86_400_000).toISOString(),
    end: p.now,
  };

  // 同じクエリから2項目を取るもの（D1 の読み書き、KV の読み書き、R2 の Class A/B）は1回だけ投げる
  const d1 = gql(Q.d1, { today: p.today }).then(rowsOf);
  const kv = gql(Q.kv, { today: p.today }).then(rowsOf);
  const r2Ops = gql(Q.r2Ops, month).then(rowsOf);
  // 未処理の reject にならないように（settle 側で拾う）
  for (const pr of [d1, kv, r2Ops]) {
    pr.catch(() => {});
  }

  const workersRequests = item(async () =>
    sumRows(rowsOf(await gql(Q.workers, today)), (r) => r.sum?.requests),
  );
  const workersAiNeurons = item(async () =>
    sumRows(rowsOf(await gql(Q.ai, today)), (r) => r.sum?.totalNeurons),
  );
  const d1RowsRead = item(async () =>
    sumRows(await d1, (r) => r.sum?.rowsRead),
  );
  const d1RowsWritten = item(async () =>
    sumRows(await d1, (r) => r.sum?.rowsWritten),
  );
  const kvReads = item(async () => kvCount(await kv, "read"));
  const kvWrites = item(async () => kvCount(await kv, "write"));
  const kvDeletes = item(async () => kvCount(await kv, "delete"));
  const kvLists = item(async () => kvCount(await kv, "list"));

  const r2StorageGb = item(async () => {
    const rows = rowsOf(await gql(Q.r2Storage, recent));
    const bytes = latestPerKey(
      rows,
      (r) => r.dimensions?.bucketName ?? "",
      (r) => r.dimensions?.datetime ?? "",
      (r) => num(r.max?.payloadSize) + num(r.max?.metadataSize),
    );
    return bytes / GB;
  });
  const r2ClassA = item(async () => r2Count(await r2Ops, "A"));
  const r2ClassB = item(async () => r2Count(await r2Ops, "B"));
  const d1StorageGb = item(async () => {
    const rows = rowsOf(
      await gql(Q.d1Storage, { from: p.yesterday, to: p.today }),
    );
    const bytes = latestPerKey(
      rows,
      (r) => r.dimensions?.databaseId ?? "",
      (r) => r.dimensions?.date ?? "",
      (r) => r.max?.databaseSizeBytes,
    );
    return bytes / GB;
  });
  const kvStorageGb = item(async () => {
    const rows = rowsOf(
      await gql(Q.kvStorage, { from: p.yesterday, to: p.today }),
    );
    const bytes = latestPerKey(
      rows,
      (r) => r.dimensions?.namespaceId ?? "",
      (r) => r.dimensions?.date ?? "",
      (r) => r.max?.byteCount,
    );
    return bytes / GB;
  });

  return {
    daily: {
      workersRequests: await workersRequests,
      workersAiNeurons: await workersAiNeurons,
      d1RowsRead: await d1RowsRead,
      d1RowsWritten: await d1RowsWritten,
      kvReads: await kvReads,
      kvWrites: await kvWrites,
      kvDeletes: await kvDeletes,
      kvLists: await kvLists,
    },
    monthly: {
      r2StorageGb: await r2StorageGb,
      r2ClassA: await r2ClassA,
      r2ClassB: await r2ClassB,
      d1StorageGb: await d1StorageGb,
      kvStorageGb: await kvStorageGb,
    },
    dayStart: p.dayStart,
    monthStart: p.monthStart,
  };
};

// Builds と同じく1分だけメモリに持つ（GraphQL は1回の表示で8本投げるため）
const CACHE_MS = 60_000;
let memo: { data: CloudflareUsage; at: number } | null = null;

export const getCloudflareUsage = async (env: Env) => {
  if (memo && Date.now() - memo.at < CACHE_MS) {
    return memo.data;
  }
  const data = await fetchCloudflareUsage(createGql(env));
  memo = { data, at: Date.now() };
  return data;
};
