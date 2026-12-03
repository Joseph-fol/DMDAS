// app/sw.ts
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist, NetworkFirst, NetworkOnly, ExpirationPlugin } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    // Never cache authenticated API endpoints or non-GET mutations
    {
      matcher: ({ url, request }) =>
        request.method !== "GET" || url.pathname.startsWith("/api/"),
      handler: new NetworkOnly(),
    },

    // Network-first for HTML page navigations so latest routes always resolve cleanly
    {
      matcher: ({ request }) =>
        request.mode === "navigate" || request.destination === "document",
      handler: new NetworkFirst({
        cacheName: "dmdas-pages-cache",
        plugins: [
          new ExpirationPlugin({
            maxAgeSeconds: 60 * 60 * 24 * 7,
            maxEntries: 50,
          }),
        ],
      }),
    },

    ...defaultCache,
  ],
});

serwist.addEventListeners();
