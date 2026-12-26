// QuotaDash Service Worker
// 役割はプッシュ通知の表示とクリック時の遷移だけ。
// データはキャッシュしない（認証付きのAPIレスポンスを端末に残さないため）。

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      // JSON でなければ本文として出す
      data = { body: event.data.text() };
    }
  }

  const title = data.title || "QuotaDash";
  const tasks = [];

  // アプリアイコンのバッジ（つけっぱなしの台数）
  if (typeof data.badge === "number" && "setAppBadge" in self.navigator) {
    tasks.push(
      (data.badge > 0
        ? self.navigator.setAppBadge(data.badge)
        : self.navigator.clearAppBadge()
      ).catch(() => {}),
    );
  }

  tasks.push(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag || "codespacedash",
      renotify: true,
      data: { url: data.url || "/" },
    }),
  );
  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin)
    .href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin) {
          await client.focus();
          return client.navigate(url);
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
