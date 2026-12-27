import { assert, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { CSRF_HEADER, CSRF_VALUE } from "../../shared/types";
import { ApiError, api, SessionExpiredError } from "./api";

const fetchMock = vi.fn<typeof fetch>();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => json({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
});

/** n 回目の呼び出しの URL・メソッド・ヘッダー・本文 */
const sent = (n = 0) => {
  const [input, init] = fetchMock.mock.calls[n];
  assert(init);
  return {
    url: String(input),
    method: init.method,
    headers: Object.fromEntries(new Headers(init.headers)),
    body: init.body,
    init,
  };
};

describe("api", () => {
  it("GET は /api を前に付け、CSRF ヘッダーを付けてリダイレクトを追わない", async () => {
    fetchMock.mockResolvedValue(json({ ok: 1 }));
    expect(await api.dashboard()).toEqual({ ok: 1 });
    expect(sent()).toMatchObject({
      url: "/api/dashboard",
      method: "GET",
      headers: { [CSRF_HEADER.toLowerCase()]: CSRF_VALUE },
      init: { credentials: "same-origin", redirect: "manual" },
    });
    // body がなければ Content-Type は付けない
    expect(sent().headers).not.toHaveProperty("content-type");
  });

  it("各 API の URL", async () => {
    await api.workersBuilds();
    await api.pulls("me/app,org/lib");
    await api.repos();
    await api.stopCodespace("a b");
    await api.pushConfig();
    await api.sendTest();
    expect(
      fetchMock.mock.calls.map((_, i) => [sent(i).method, sent(i).url]),
    ).toEqual([
      ["GET", "/api/workers-builds"],
      ["GET", `/api/pulls?repos=${encodeURIComponent("me/app,org/lib")}`],
      ["GET", "/api/repos"],
      ["POST", "/api/codespaces/a%20b/stop"],
      ["GET", "/api/push/config"],
      ["POST", "/api/push/test"],
    ]);
  });

  it("購読は必要なフィールドだけを JSON で送る", async () => {
    await api.subscribe({
      endpoint: "https://push.example.com/a",
      keys: { p256dh: "p", auth: "a" },
      expirationTime: null,
    });
    expect(sent()).toMatchObject({
      url: "/api/push/subscriptions",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"endpoint":"https://push.example.com/a","keys":{"p256dh":"p","auth":"a"}}',
    });
  });

  it("形の違う購読は送らない", async () => {
    await expect(api.subscribe({ endpoint: "https://x" })).rejects.toThrow(
      "keys",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("購読の削除は endpoint を JSON で送る", async () => {
    await api.unsubscribe("https://push.example.com/a");
    expect(sent()).toMatchObject({
      url: "/api/push/subscriptions",
      method: "DELETE",
      body: '{"endpoint":"https://push.example.com/a"}',
    });
  });

  it("Access のリダイレクトはセッション切れ", async () => {
    const res = new Response(null, { status: 200 });
    Object.defineProperty(res, "type", { value: "opaqueredirect" });
    fetchMock.mockResolvedValue(res);
    await expect(api.dashboard()).rejects.toBeInstanceOf(SessionExpiredError);
  });

  it("401 もセッション切れ", async () => {
    fetchMock.mockResolvedValue(json({ error: "x" }, 401));
    const e = await api.dashboard().catch((error: unknown) => error);
    expect(e).toBeInstanceOf(SessionExpiredError);
    assert(e instanceof ApiError);
    expect(e.status).toBe(401);
  });

  it("エラー応答は error の文言とステータスを持つ", async () => {
    fetchMock.mockResolvedValue(json({ error: "GitHub API 502" }, 502));
    await expect(api.dashboard()).rejects.toMatchObject({
      status: 502,
      message: "GitHub API 502",
    });
  });

  it("JSON でないエラー応答は HTTP ステータスを文言にする", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 500 }));
    await expect(api.dashboard()).rejects.toMatchObject({
      status: 500,
      message: "HTTP 500",
    });
  });

  it("error のない JSON のエラー応答も HTTP ステータスを文言にする", async () => {
    fetchMock.mockResolvedValue(json({}, 400));
    await expect(api.pulls("x")).rejects.toThrow("HTTP 400");
  });
});
