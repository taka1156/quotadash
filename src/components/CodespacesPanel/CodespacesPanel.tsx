import clsx from "clsx";
import { useState } from "react";
import { codespacesFreeHours, codespacesQuota } from "@/lib/codespacesQuota";
import { UNKNOWN } from "@/lib/format";
import { GITHUB_PLANS } from "@/lib/plans";
import type { GithubPlan } from "@/lib/plans";
import { statusText } from "@/lib/sectionStatus";
import type { BillingUsageSummary, Codespace, SectionState } from "@/lib/types";
import { BasePanel } from "../shared/BasePanel/BasePanel";
import { QuotaBar } from "../shared/QuotaBar/QuotaBar";
import { StatusNote } from "../shared/StatusNote/StatusNote";
import {
  csActions,
  csBtn,
  csBtnDanger,
  csDetail,
  csDetailSpan,
  csItem,
  csItemForgotten,
  csList,
  csMeta,
  csName,
  csRepo,
  csTime,
  csTop,
  csWarn,
  emptyState,
  quotaBox,
  stateAvailable,
  stateAvailableBadge,
  stateBadge,
  stateDot,
  stateFailed,
  stateFailedBadge,
  stateIdleBadge,
  stateStarting,
  stateStartingBadge,
  stateStopping,
  stateStoppingBadge,
} from "./style.css";

const STATE_LABEL: Record<string, string> = {
  Available: "稼働中",
  Starting: "起動中",
  Stopping: "停止中",
  Rebuilding: "再構築中",
  ShuttingDown: "シャットダウン中",
  Shutdown: "停止",
  Failed: "エラー",
  Deleted: "削除済み",
  Unavailable: "利用不可",
};

type Tone = "available" | "starting" | "stopping" | "failed" | "idle";

const toneOf = (state: string): Tone => {
  switch (state) {
    case "Available":
      return "available";
    case "Starting":
    case "Rebuilding":
      return "starting";
    case "Stopping":
    case "ShuttingDown":
      return "stopping";
    case "Failed":
    case "Deleted":
    case "Unavailable":
      return "failed";
    default:
      return "idle";
  }
};

const DOT: Record<Tone, string | undefined> = {
  available: stateAvailable,
  starting: stateStarting,
  stopping: stateStopping,
  failed: stateFailed,
  idle: undefined,
};

const BADGE: Record<Tone, string | undefined> = {
  available: stateAvailableBadge,
  starting: stateStartingBadge,
  stopping: stateStoppingBadge,
  failed: stateFailedBadge,
  idle: stateIdleBadge,
};

const ORDER: Record<Tone, number> = {
  available: 0,
  starting: 1,
  stopping: 1,
  failed: 2,
  idle: 3,
};

const fmt = (bytes: number) => {
  const gb = bytes / 1024 / 1024 / 1024;
  return gb >= 1
    ? `${gb.toFixed(0)}GB`
    : `${(bytes / 1024 / 1024).toFixed(0)}MB`;
};

const minutesSince = (s: string | null) =>
  s ? (Date.now() - new Date(s).getTime()) / 60_000 : 0;

const fmtAgo = (s: string | null) => {
  if (!s) {
    return UNKNOWN;
  }
  const min = minutesSince(s);
  if (Number.isNaN(min)) {
    return UNKNOWN;
  }
  if (min < 60) {
    return `${Math.floor(min)}分前`;
  }
  if (min < 1440) {
    return `${Math.floor(min / 60)}時間前`;
  }
  return `${Math.floor(min / 1440)}日前`;
};

const fmtUntil = (s: string | null) => {
  if (!s) {
    return null;
  }
  const days = (new Date(s).getTime() - Date.now()) / 86_400_000;
  if (Number.isNaN(days)) {
    return null;
  }
  return days < 1 ? "1日以内" : `${Math.floor(days)}日後`;
};

interface Props {
  codespaces: SectionState<Array<Codespace>>;
  notifyAfterMin: number;
  onStop: (name: string) => Promise<void>;
  billing: SectionState<BillingUsageSummary>;
  plan: GithubPlan;
}

const Quota = ({
  billing,
  plan,
}: {
  billing: SectionState<BillingUsageSummary>;
  plan: GithubPlan;
}) => {
  const { label } = GITHUB_PLANS[plan];
  const hours = `${label} の無料枠（2コア換算）`;
  const storage = `${label} のストレージ枠（停止中も加算）`;
  if (billing.status !== "ok") {
    const why = statusText(billing);
    return (
      <div className={quotaBox}>
        <QuotaBar
          label={hours}
          free={codespacesFreeHours(plan)}
          unit="時間"
          unavailable={why}
        />
        <QuotaBar
          label={storage}
          free={GITHUB_PLANS[plan].codespacesStorageGbMonth}
          unit="GB-月"
          unavailable={why}
        />
      </div>
    );
  }
  const q = codespacesQuota(billing.data, plan);
  return (
    <div className={quotaBox}>
      <QuotaBar
        label={hours}
        used={q.usedHours}
        free={q.freeHours}
        unit="時間"
      />
      <QuotaBar
        label={storage}
        used={q.usedStorageGbMonth}
        free={q.freeStorageGbMonth}
        unit="GB-月"
      />
    </div>
  );
};

export const CodespacesPanel = ({
  codespaces: state,
  notifyAfterMin,
  onStop,
  billing,
  plan,
}: Props) => {
  const [stopping, setStopping] = useState<string | null>(null);
  const [stopError, setStopError] = useState<string | null>(null);

  if (state.status !== "ok") {
    return (
      <BasePanel title="Codespaces" icon="⬡" subTitle="—">
        <Quota billing={billing} plan={plan} />
        <StatusNote state={state} what="Codespaces の一覧" />
      </BasePanel>
    );
  }
  const codespaces = state.data;
  const running = codespaces.filter((c) => c.state === "Available").length;
  const total = codespaces.length;
  const subTitle = `${running} 稼働中 / ${total} 合計`;

  const handleStop = async (cs: Codespace) => {
    if (!confirm(`${cs.display_name || cs.name} を停止しますか？`)) {
      return;
    }
    setStopping(cs.name);
    setStopError(null);
    try {
      await onStop(cs.name);
    } catch (error) {
      setStopError(error instanceof Error ? error.message : String(error));
    } finally {
      setStopping(null);
    }
  };

  if (total === 0) {
    return (
      <BasePanel title="Codespaces" icon="⬡" subTitle={subTitle} badgeText="0">
        <Quota billing={billing} plan={plan} />
        <div className={emptyState}>
          コードスペースはありません 🎉
          <br />
          <small>
            表示されるはずのものがない場合は、GITHUB_TOKEN に
            <code>Codespaces (read)</code> 権限があるか確認してください
          </small>
        </div>
      </BasePanel>
    );
  }

  const sorted = [...codespaces].sort(
    (a, b) =>
      ORDER[toneOf(a.state)] - ORDER[toneOf(b.state)] ||
      new Date(b.last_used_at ?? 0).getTime() -
        new Date(a.last_used_at ?? 0).getTime(),
  );

  return (
    <BasePanel
      title="Codespaces"
      icon="⬡"
      subTitle={subTitle}
      badgeText={`${total}`}
    >
      <Quota billing={billing} plan={plan} />
      {stopError && <p className={csWarn}>⚠️ {stopError}</p>}
      <div className={csList}>
        {sorted.map((cs) => {
          const tone = toneOf(cs.state);
          const forgotten =
            tone === "available" &&
            minutesSince(cs.last_used_at) >= notifyAfterMin;
          const deleteIn =
            tone === "available" ? null : fmtUntil(cs.retention_expires_at);

          return (
            <div
              key={cs.id}
              className={clsx(csItem, forgotten && csItemForgotten)}
            >
              <div className={csTop}>
                <span className={clsx(stateDot, DOT[tone])} />
                <span className={csName}>{cs.display_name || cs.name}</span>
                <span className={clsx(stateBadge, BADGE[tone])}>
                  {STATE_LABEL[cs.state] ?? cs.state}
                </span>
              </div>
              <div className={csMeta}>
                <span className={csRepo}>{cs.repository.full_name}</span>
                <span className={csDetail}>
                  {cs.machine ? (
                    <>
                      <span className={csDetailSpan}>
                        {cs.machine.cpus}コア
                      </span>
                      <span className={csDetailSpan}>
                        {fmt(cs.machine.memory_in_bytes)} RAM
                      </span>
                      <span className={csDetailSpan}>
                        {fmt(cs.machine.storage_in_bytes)} ストレージ
                      </span>
                    </>
                  ) : (
                    <span className={csDetailSpan}>マシン情報なし</span>
                  )}
                  <span className={csDetailSpan}>{cs.location}</span>
                </span>
                <span className={csTime}>
                  最終使用: {fmtAgo(cs.last_used_at)}
                  {cs.idle_timeout_minutes
                    ? ` ・ 自動停止 ${cs.idle_timeout_minutes}分`
                    : ""}
                  {deleteIn ? ` ・ 自動削除 ${deleteIn}` : ""}
                </span>
                {forgotten && (
                  <span className={csWarn}>
                    ⏰ {notifyAfterMin}
                    分以上使われていません。つけっぱなしかもしれません
                  </span>
                )}
                {cs.has_unpushed_changes && (
                  <span className={csWarn}>
                    ⚠ 未コミット/未プッシュの変更あり
                  </span>
                )}
              </div>
              <div className={csActions}>
                <a
                  className={csBtn}
                  href={cs.web_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  開く
                </a>
                {tone === "available" && (
                  <button
                    type="button"
                    className={clsx(csBtn, csBtnDanger)}
                    onClick={() => void handleStop(cs)}
                    disabled={stopping === cs.name}
                  >
                    {stopping === cs.name ? "停止中…" : "停止"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </BasePanel>
  );
};
