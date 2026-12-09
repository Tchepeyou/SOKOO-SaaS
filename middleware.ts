import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

export async function middleware(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico
     * - PWA Service Worker & Workbox assets (sw.js, workbox-*, fallback-*, swe-worker-*, manifest.json, ~offline)
     * - Static images & fonts
     */
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.json|workbox-.*|fallback-.*|swe-worker-.*|~offline|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)',
  ],
}
