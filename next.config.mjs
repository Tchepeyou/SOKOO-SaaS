import withPWAInit from "@ducanh2912/next-pwa";

/** @type {import('next').NextConfig} */
const nextConfig = {
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  async headers() {
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.google.com https://www.gstatic.com https://apis.google.com https://*.firebaseapp.com https://*.googleapis.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google.com https://api.chariow.com https://api.fedapay.com https://sandbox-api.fedapay.com",
      "frame-src 'self' https://www.google.com https://*.firebaseapp.com https://checkout.stripe.com https://*.chariow.com https://*.fedapay.com",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), interest-cohort=()" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
    ];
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
