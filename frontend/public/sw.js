// Minimal service worker: makes the app installable. Network-only on purpose —
// CRM data must always be live, so nothing is cached.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
