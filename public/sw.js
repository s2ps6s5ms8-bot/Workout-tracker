self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let title = "Trainz";
  let body = "Rest done";
  try {
    const payload = event.data ? event.data.json() : null;
    if (payload && typeof payload.title === "string") title = payload.title;
    if (payload && typeof payload.body === "string") body = payload.body;
  } catch {
    // Keep the default rest-done copy if the payload is not JSON.
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: "trainz-rest",
      renotify: true,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const open = clients.find((client) => "focus" in client);
      if (open) return open.focus();
      return self.clients.openWindow("/");
    }),
  );
});
