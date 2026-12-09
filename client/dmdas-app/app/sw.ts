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

// Ensure precache URLs always use forward slashes (fixes Windows build paths like /icons\\icon-192x192.png)
const normalizedPrecacheEntries = (self.__SW_MANIFEST || []).map((entry) =>
  typeof entry === "string"
    ? entry.replace(/\\/g, "/")
    : { ...entry, url: entry.url.replace(/\\/g, "/") }
);

const serwist = new Serwist({
  precacheEntries: normalizedPrecacheEntries,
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
        networkTimeoutSeconds: 5,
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
  fallbacks: {
    entries: [
      {
        url: '/~offline',
        matcher({request}){
          return request.destination === 'document'
        }
      }
    ]
  }
});

serwist.addEventListeners();
