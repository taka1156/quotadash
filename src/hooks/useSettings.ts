import { useCallback, useState } from "react";
import { z } from "zod";
import {
  COPILOT_PLAN_KEYS,
  GITHUB_PLAN_KEYS,
  WORKERS_PLAN_KEYS,
} from "@/lib/plans";
import type { CopilotPlan, GithubPlan, WorkersPlan } from "@/lib/plans";
import { IS_STATIC_PREVIEW } from "@/lib/preview";
import { storageItem } from "@/lib/storage";
import type { ComponentStatus } from "@/lib/types";
import { isRepoName, MAX_FAVORITES, uniqueRepos } from "../../shared/repos";

const KEY = "codespacedash:settings";

/** GitHub / Cloudflare / PR のどのタブを表示するか */
export type ServiceTab = "github" | "cloudflare" | "pulls";
const SERVICE_TABS: ReadonlyArray<ServiceTab> = [
  "github",
  "cloudflare",
  "pulls",
];

/** 静的プレビューで最初から入れておくお気に入り（疑似データの PR が出る） */
export const PREVIEW_FAVORITES = [
  "example/web-app",
  "example/api-server",
  "example/docs-site",
];

/** デバッグ：全項目を「取れなかった」状態にして見た目を確かめる */
export type DebugSectionState = "" | "unconfigured" | "forbidden" | "error";
export const DEBUG_SECTION_STATES: ReadonlyArray<DebugSectionState> = [
  "",
  "unconfigured",
  "forbidden",
  "error",
];

/** デバッグ：見ているコンポーネントをすべてこの状態にする（障害の表示を確かめる） */
export type DebugServiceStatus = "" | ComponentStatus;
export const DEBUG_SERVICE_STATUSES: ReadonlyArray<DebugServiceStatus> = [
  "",
  "degraded_performance",
  "partial_outage",
  "major_outage",
  "under_maintenance",
];

export interface DebugSettings {
  enabled: boolean;
  sectionState: DebugSectionState;
  serviceStatus: DebugServiceStatus;
  githubPlan: GithubPlan | "";
  copilotPlan: CopilotPlan | "";
  workersPlan: WorkersPlan | "";
  codespacesHours: string;
  codespacesStorageGb: string;
  actionsMinutes: string;
  workersMinutes: string;
  copilotUsd: string;
  /** GitHub トークンの期限までの日数（期限の警告を確かめる） */
  githubTokenDays: string;
}

export interface Settings {
  githubPlan: GithubPlan | "auto";
  copilotPlan: CopilotPlan;
  workersPlan: WorkersPlan | "auto";
  serviceTab: ServiceTab;
  /** PR タブに出すリポジトリ（owner/repo、登録した順） */
  favorites: Array<string>;
  debug: DebugSettings;
}

export const EMPTY_DEBUG: DebugSettings = {
  enabled: false,
  sectionState: "",
  serviceStatus: "",
  githubPlan: "",
  copilotPlan: "",
  workersPlan: "",
  codespacesHours: "",
  codespacesStorageGb: "",
  actionsMinutes: "",
  workersMinutes: "",
  copilotUsd: "",
  githubTokenDays: "",
};

export const SAMPLE_DEBUG: Partial<DebugSettings> = {
  codespacesHours: "48",
  codespacesStorageGb: "11.5",
  actionsMinutes: "1650",
  workersMinutes: "1280",
  copilotUsd: "7.4",
};

const DEFAULTS: Settings = {
  githubPlan: "auto",
  copilotPlan: "pro",
  workersPlan: "auto",
  serviceTab: "github",
  favorites: IS_STATIC_PREVIEW ? PREVIEW_FAVORITES : [],
  debug: IS_STATIC_PREVIEW
    ? { ...EMPTY_DEBUG, ...SAMPLE_DEBUG, enabled: true }
    : EMPTY_DEBUG,
};

/** 選択肢のどれかでなければ fallback にする */
const oneOf = <T extends string>(values: ReadonlyArray<T>, fallback: T) =>
  z.enum(values).catch(fallback);

const text = z.string().catch("");

const DebugSchema = z.object({
  enabled: z
    .boolean()
    .catch(false)
    .transform((enabled) => IS_STATIC_PREVIEW || enabled),
  sectionState: oneOf(DEBUG_SECTION_STATES, ""),
  serviceStatus: oneOf(DEBUG_SERVICE_STATUSES, ""),
  githubPlan: oneOf<GithubPlan | "">(["", ...GITHUB_PLAN_KEYS], ""),
  copilotPlan: oneOf<CopilotPlan | "">(["", ...COPILOT_PLAN_KEYS], ""),
  workersPlan: oneOf<WorkersPlan | "">(["", ...WORKERS_PLAN_KEYS], ""),
  codespacesHours: text,
  codespacesStorageGb: text,
  actionsMinutes: text,
  workersMinutes: text,
  copilotUsd: text,
  githubTokenDays: text,
});

// 古い版の aiProvider / claudePlan / buildsTab は読まずに捨てる
const SettingsSchema = z.object({
  githubPlan: oneOf<GithubPlan | "auto">(
    ["auto", ...GITHUB_PLAN_KEYS],
    DEFAULTS.githubPlan,
  ),
  copilotPlan: oneOf(COPILOT_PLAN_KEYS, DEFAULTS.copilotPlan),
  workersPlan: oneOf<WorkersPlan | "auto">(
    ["auto", ...WORKERS_PLAN_KEYS],
    DEFAULTS.workersPlan,
  ),
  serviceTab: oneOf(SERVICE_TABS, DEFAULTS.serviceTab),
  /** 形の正しい名前だけを、重複なしで上限まで残す */
  favorites: z
    .array(z.unknown())
    .transform((v) => uniqueRepos(v.filter(isRepoName)).slice(0, MAX_FAVORITES))
    .catch(() => (IS_STATIC_PREVIEW ? PREVIEW_FAVORITES : [])),
  debug: DebugSchema.catch(() => DebugSchema.parse({})),
}) satisfies z.ZodType<Settings>;

const stored = storageItem(KEY, SettingsSchema, () => DEFAULTS);

export const useSettings = () => {
  const [settings, setState] = useState<Settings>(stored.get);

  const update = useCallback((patch: Partial<Settings>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      stored.set(next);
      return next;
    });
  }, []);

  const updateDebug = useCallback((patch: Partial<DebugSettings>) => {
    setState((prev) => {
      const debug = { ...prev.debug, ...patch };
      if (IS_STATIC_PREVIEW) {
        debug.enabled = true;
      }
      const next = { ...prev, debug };
      stored.set(next);
      return next;
    });
  }, []);

  return { settings, update, updateDebug };
};
