import withPWAInit from "@ducanh2912/next-pwa";

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
};

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  cacheOnFrontEndNav: false,
  aggressiveFrontEndNavCaching: false,
  reloadOnOnline: false,
  fallbacks: {
    document: "/~offline",
  },
  workboxOptions: {
    skipWaiting: true,
    clientsClaim: true,
    runtimeCaching: [
      {
        // 1. Pages HTML /dashboard/* (rechargement complet & pull-to-refresh mobile 90 jours)
        // Strictement réservé aux requêtes document HTML (jamais de payloads RSC text/x-component)
        urlPattern: ({ url, request }) =>
          url.pathname.startsWith("/dashboard") && request.mode === "navigate",
        handler: "NetworkFirst",
        options: {
          cacheName: "sokoo-dashboard-pages-v3",
          networkTimeoutSeconds: 2,
          expiration: {
            maxEntries: 100,
            maxAgeSeconds: 90 * 24 * 60 * 60,
          },
          cacheableResponse: {
            statuses: [200],
          },
          matchOptions: {
            ignoreSearch: true,
            ignoreVary: true,
          },
          plugins: [
            {
              // Ne met en cache QUE du vrai HTML 200 (jamais de redirect ni de RSC text/x-component)
              // et retire Vary/Set-Cookie pour garantir un match 100% fiable au F5/pull-to-refresh
              cacheWillUpdate: async ({ response }) => {
                if (
                  !response ||
                  response.status !== 200 ||
                  response.type === "opaqueredirect" ||
                  response.redirected
                ) {
                  return null;
                }
                const ct = response.headers.get("content-type") || "";
                if (!ct.includes("text/html")) {
                  return null;
                }
                const headers = new Headers(response.headers);
                headers.delete("vary");
                headers.delete("set-cookie");
                return new Response(response.body, {
                  status: response.status,
                  statusText: response.statusText,
                  headers,
                });
              },
              // Filet de sécurité : si la sous-page exacte n'était pas en cache,
              // sert l'App Shell /dashboard déjà en cache
              handlerDidError: async () => {
                const cache = await caches.open("sokoo-dashboard-pages-v3");
                const shell = await cache.match("/dashboard", {
                  ignoreSearch: true,
                  ignoreVary: true,
                });
                if (shell) return shell;
                return caches.match("/~offline", {
                  ignoreSearch: true,
                  ignoreVary: true,
                });
              },
            },
          ],
        },
      },
      {
        // 2. Navigation interne Next.js App Router (payloads RSC uniquement) : 90 jours
        urlPattern: ({ url, request }) =>
          url.pathname.startsWith("/dashboard") &&
          request.mode !== "navigate" &&
          (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")),
        handler: "NetworkFirst",
        options: {
          cacheName: "sokoo-dashboard-rsc-v3",
          networkTimeoutSeconds: 2,
          expiration: {
            maxEntries: 200,
            maxAgeSeconds: 90 * 24 * 60 * 60,
          },
          cacheableResponse: {
            statuses: [200],
          },
          matchOptions: {
            ignoreSearch: true,
            ignoreVary: true,
          },
          plugins: [
            {
              cacheWillUpdate: async ({ response }) => {
                if (!response || response.status !== 200 || response.redirected) {
                  return null;
                }
                const ct = response.headers.get("content-type") || "";
                if (!ct.includes("text/x-component")) {
                  return null;
                }
                const headers = new Headers(response.headers);
                headers.delete("vary");
                headers.delete("set-cookie");
                return new Response(response.body, {
                  status: response.status,
                  statusText: response.statusText,
                  headers,
                });
              },
            },
          ],
        },
      },
      {
        // 3. Assets statiques Next.js (JS, CSS, chunks) : 1 an
        urlPattern: /\/_next\/static\/.*/i,
        handler: "CacheFirst",
        options: {
          cacheName: "sokoo-next-static-v3",
          expiration: {
            maxEntries: 500,
            maxAgeSeconds: 365 * 24 * 60 * 60,
          },
          cacheableResponse: {
            statuses: [0, 200],
          },
        },
      },
      {
        // 4. Images, icônes, polices : 1 an
        urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|ico|woff|woff2|ttf)$/i,
        handler: "CacheFirst",
        options: {
          cacheName: "sokoo-media-v3",
          expiration: {
            maxEntries: 200,
            maxAgeSeconds: 365 * 24 * 60 * 60,
          },
          cacheableResponse: {
            statuses: [0, 200],
          },
        },
      },
      {
        // 5. Pages publiques HTML (/, /login, /~offline, hors API/admin) : 90 jours
        urlPattern: ({ url, sameOrigin, request }) =>
          sameOrigin &&
          request.mode === "navigate" &&
          !url.pathname.startsWith("/api/") &&
          !url.pathname.startsWith("/admin") &&
          !url.pathname.startsWith("/dashboard"),
        handler: "NetworkFirst",
        options: {
          cacheName: "sokoo-pages-v3",
          networkTimeoutSeconds: 2,
          expiration: {
            maxEntries: 80,
            maxAgeSeconds: 90 * 24 * 60 * 60,
          },
          cacheableResponse: {
            statuses: [200],
          },
          matchOptions: {
            ignoreSearch: true,
            ignoreVary: true,
          },
          plugins: [
            {
              cacheWillUpdate: async ({ response }) => {
                if (
                  !response ||
                  response.status !== 200 ||
                  response.type === "opaqueredirect" ||
                  response.redirected
                ) {
                  return null;
                }
                const ct = response.headers.get("content-type") || "";
                if (!ct.includes("text/html")) {
                  return null;
                }
                const headers = new Headers(response.headers);
                headers.delete("vary");
                headers.delete("set-cookie");
                return new Response(response.body, {
                  status: response.status,
                  statusText: response.statusText,
                  headers,
                });
              },
            },
          ],
        },
      },
    ],
  },
});

export default withPWA(nextConfig);
