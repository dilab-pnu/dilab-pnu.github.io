// DI Lab @ PNU — Service Worker for Background Web Push Calendar Notifications
// Intentionally does NOT intercept fetch() so GitHub Pages assets always stay fresh.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function resolveSafeUrl(raw) {
  const fallback = new URL("./#calendar", self.location.origin).href;
  if (!raw || typeof raw !== "string") return fallback;
  try {
    const u = new URL(raw, self.location.origin);
    return u.origin === self.location.origin ? u.href : fallback;
  } catch (_) {
    return fallback;
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (_) {
      try {
        data = { body: event.data.text() };
      } catch (_) {}
    }
  }
  const title = (data && data.title) || "DI Lab 일정 알림";
  const body = (data && data.body) || "새로운 연구실 일정 알림이 도착했습니다.";
  const targetUrl = resolveSafeUrl(data && data.url);
  const tag = (data && data.tag) || "dilab-calendar";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "assets/logos/logo_w4_192.png",
      badge: "assets/logos/logo_w4_192.png",
      tag,
      renotify: true,
      data: { url: targetUrl }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = resolveSafeUrl(event.notification && event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        let sameOrigin = false;
        try {
          sameOrigin = Boolean(client.url && new URL(client.url).origin === self.location.origin);
        } catch (_) {}
        if (sameOrigin && "focus" in client) {
          return client
            .focus()
            .then((focused) => (focused && typeof focused.navigate === "function" ? focused.navigate(targetUrl) : focused))
            .catch(() => (self.clients.openWindow ? self.clients.openWindow(targetUrl) : undefined));
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
