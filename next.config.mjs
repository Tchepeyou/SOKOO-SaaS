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
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: false,
  fallbacks: {
    document: "/~offline",
  },
  workboxOptions: {
    skipWaiting: true,
    clientsClaim: true,
    runtimeCaching: [
      {
        // 1. Pages HTML /dashboard/* : mode hors ligne 90 jours (rechargement complet supporté)
        urlPattern: ({ url, request }) =>
          url.pathname.startsWith("/dashboard") && request.mode === "navigate",
        handler: "NetworkFirst",
        options: {
          cacheName: "sokoo-dashboard-pages-v1",
          networkTimeoutSeconds: 3,
          expiration: {
            maxEntries: 100,
            maxAgeSeconds: 90 * 24 * 60 * 60,
          },
          cacheableResponse: {
            statuses: [0, 200],
          },
          matchOptions: {
            ignoreSearch: true,
          },
        },
      },
      {
        // 2. Navigation interne Next.js App Router (RSC payloads) pour /dashboard/* : 90 jours
        urlPattern: ({ url, request }) =>
          url.pathname.startsWith("/dashboard") && request.mode !== "navigate",
        handler: "NetworkFirst",
        options: {
          cacheName: "sokoo-dashboard-rsc-v1",
          networkTimeoutSeconds: 3,
          expiration: {
            maxEntries: 200,
            maxAgeSeconds: 90 * 24 * 60 * 60,
          },
          cacheableResponse: {
            statuses: [0, 200],
          },
          matchOptions: {
            ignoreSearch: true,
          },
        },
      },
      {
        // 3. Assets statiques Next.js (JS, CSS, chunks) : 1 an
        urlPattern: /\/_next\/static\/.*/i,
        handler: "CacheFirst",
        options: {
          cacheName: "sokoo-next-static-v1",
          expiration: {
            maxEntries: 400,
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
          cacheName: "sokoo-media-v1",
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
        // 5. Autres routes GET même origine (hors API/auth) : 30 jours
        urlPattern: ({ url, sameOrigin }) =>
          sameOrigin && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/admin"),
        handler: "NetworkFirst",
        options: {
          cacheName: "sokoo-other-v1",
          networkTimeoutSeconds: 5,
          expiration: {
            maxEntries: 60,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          },
          cacheableResponse: {
            statuses: [0, 200],
          },
        },
      },
    ],
  },
});

export default withPWA(nextConfig);
