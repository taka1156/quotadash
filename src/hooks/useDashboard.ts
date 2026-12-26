import { useCallback, useEffect, useRef, useState } from "react";
import { api, SessionExpiredError } from "@/lib/api";
import { IS_STATIC_PREVIEW } from "@/lib/preview";
import type {
  DashboardApiResponse,
  DashboardResponse,
  WorkersBuildsResponse,
} from "@/lib/types";

const REFRESH_MS = 60_000;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * /dashboard と /workers-builds を並べて取り、1つの DashboardResponse にまとめる。
 * Workers Builds だけ取れなくても、ほかのパネルは表示する（セッション切れは全体のエラー）
 */
const fetchDashboard = async (): Promise<DashboardResponse> => {
  const [dashboard, workers] = await Promise.all([
    api.get<DashboardApiResponse>("/dashboard"),
    api
      .get<WorkersBuildsResponse>("/workers-builds")
      .catch((error: unknown): WorkersBuildsResponse => {
        if (error instanceof SessionExpiredError) {
          throw error;
        }
        return { builds: { status: "error", message: messageOf(error) } };
      }),
  ]);
  return {
    ...dashboard,
    cloudflare: { ...dashboard.cloudflare, builds: workers.builds },
  };
};

// Badging API（インストールしたPWAのアイコンに数字を出す）。非対応環境では何もしない
const setAppBadge = (count: number) => {
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  const p = count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.();
  p?.catch(() => {});
};

export const useDashboard = () => {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const inFlight = useRef(false);
  const pending = useRef(false);

  const fetchAll = useCallback(async () => {
    if (IS_STATIC_PREVIEW) {
      return;
    }
    if (inFlight.current) {
      pending.current = true;
      return;
    }
    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      do {
        pending.current = false;
        setData(await fetchDashboard());
      } while (pending.current);
    } catch (error_) {
      if (error_ instanceof SessionExpiredError) {
        setSessionExpired(true);
      }
      setError(messageOf(error_));
    } finally {
      inFlight.current = false;
      pending.current = false;
      setLoading(false);
    }
  }, []);

  const stopCodespace = useCallback(
    async (name: string) => {
      if (IS_STATIC_PREVIEW) {
        throw new Error("静的プレビューでは停止できません");
      }
      await api.post(`/codespaces/${encodeURIComponent(name)}/stop`);
      // 停止処理は数秒かかるので少し待ってから再取得
      setTimeout(fetchAll, 3000);
    },
    [fetchAll],
  );

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) {
        void fetchAll();
      }
    }, REFRESH_MS);
    const onVisible = () => {
      if (!document.hidden) {
        void fetchAll();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchAll]);

  // タブのタイトルに稼働中の台数、アプリアイコンのバッジにつけっぱなしの台数を出す
  useEffect(() => {
    const codespaces =
      data?.github.codespaces.status === "ok"
        ? data.github.codespaces.data
        : null;
    if (!data || !codespaces) {
      return;
    }
    const running = codespaces.filter((c) => c.state === "Available").length;
    document.title = running ? `(${running}) QuotaDash` : "QuotaDash";

    const forgotten = codespaces.filter(
      (c) =>
        c.state === "Available" &&
        c.last_used_at &&
        (Date.now() - new Date(c.last_used_at).getTime()) / 60_000 >=
          data.notifyAfterMin,
    ).length;
    setAppBadge(forgotten);
  }, [data]);

  return {
    data,
    loading,
    error,
    sessionExpired,
    lastFetched: data ? new Date(data.fetchedAt) : null,
    fetchAll,
    stopCodespace,
  };
};
