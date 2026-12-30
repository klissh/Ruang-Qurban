import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { PESAN_LAYANAN_OFFLINE } from '@/lib/errors'
import { fetchBerbatas, getUserBerbatas } from '@/lib/supabase/fetch'

const PUBLIC_PREFIXES = [
  '/login',
  '/register',
  '/verify-email',
  '/auth/callback',
  '/tracking',
  '/api/tracking',
  '/daftar',
  '/api/daftar',
  '/api/demo',
  '/_next',
  '/favicon',
]

const PROTECTED_PAGE_PREFIXES = ['/w/', '/waiting']
const PROTECTED_API_PREFIXES  = [
  '/api/hewan', '/api/jamaah', '/api/kurir',
  '/api/periode', '/api/pengantaran', '/api/import', '/api/workspace', '/api/qr',
  '/api/pendaftaran', '/api/rekap',
]

const rateLimitMap = new Map<string, { count: number; resetAt: number }>()
function checkRateLimit(ip: string, limit: number, windowMs = 60_000): boolean {
  const now = Date.now()
  const entry = rateLimitMap.get(ip)
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (entry.count >= limit) return false
  entry.count++
  return true
}

// Next.js 16: export harus bernama "proxy" (konvensi baru menggantikan "middleware")
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (['/api/tracking', '/api/daftar', '/api/demo'].some((p) => pathname.startsWith(p))) {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '127.0.0.1'
    // shortcut: hitungan disimpan di memori tiap instance server; pakai Vercel Firewall bila ada serangan nyata
    const tracking = pathname.startsWith('/api/tracking')
    const kunci = tracking ? ip : `${pathname.split('/')[2]}:${request.method}:${ip}`
    // Tebakan kode dibatasi database (migrasi 017); di sini cukup menahan banjir permintaan dari satu jaringan
    if (!checkRateLimit(kunci, tracking ? 60 : 10)) {
      return NextResponse.json({ error: 'Terlalu banyak permintaan.' }, { status: 429, headers: { 'Retry-After': '60' } })
    }
  }

  const isPublic = PUBLIC_PREFIXES.some((p) => pathname.startsWith(p)) || pathname === '/'
  if (isPublic) return NextResponse.next()

  const isProtectedPage = PROTECTED_PAGE_PREFIXES.some((p) => pathname.startsWith(p))
  const isProtectedApi  = PROTECTED_API_PREFIXES.some((p) => pathname.startsWith(p))
  if (!isProtectedPage && !isProtectedApi) return NextResponse.next()

  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchBerbatas },
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { user, offline } = await getUserBerbatas(supabase)

  if (!user) {
    if (isProtectedApi && offline) return NextResponse.json({ error: PESAN_LAYANAN_OFFLINE }, { status: 503 })
    if (isProtectedApi) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('from', pathname)
    if (offline) loginUrl.searchParams.set('error', 'service_unavailable')
    return NextResponse.redirect(loginUrl)
  }

  return response
}

export const config = {
  matcher: [
    '/((?!w/|_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    // Prefetch menu hanya mengambil kerangka loading.tsx, jadi tidak perlu getUser per tautan.
    // Halaman tetap memeriksa sesi dan izin sendiri lewat requirePageAccess().
    { source: '/w/:path*', missing: [{ type: 'header', key: 'next-router-prefetch' }] },
  ],
}
