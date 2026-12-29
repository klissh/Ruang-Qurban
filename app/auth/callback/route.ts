import { NextResponse } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { isAuthOffline } from '@/lib/errors'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code        = searchParams.get('code')
  const token_hash  = searchParams.get('token_hash')
  const type        = searchParams.get('type')
  const errorParam  = searchParams.get('error')

  if (errorParam) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`)
  }

  const supabase = await createClient()

  if (token_hash && type) {
    // Email confirmation / magic link / password recovery (token_hash based)
    const { error: verifyError } = await supabase.auth.verifyOtp({
      token_hash,
      type: type as EmailOtpType,
    })
    if (verifyError) {
      console.error('verifyOtp error:', verifyError.message)
      return NextResponse.redirect(`${origin}/login?error=${isAuthOffline(verifyError) ? 'service_unavailable' : 'verify_failed'}`)
    }

    // Recovery flow → halaman reset password
    if (type === 'recovery') {
      return NextResponse.redirect(`${origin}/reset-password`)
    }
  } else if (code) {
    // PKCE code exchange (OAuth / fallback)
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
    if (exchangeError) {
      console.error('exchangeCodeForSession error:', exchangeError.message)
      return NextResponse.redirect(`${origin}/login?error=${isAuthOffline(exchangeError) ? 'service_unavailable' : 'auth_failed'}`)
    }
  } else {
    return NextResponse.redirect(`${origin}/login?error=no_code`)
  }

  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.redirect(`${origin}/login${isAuthOffline(userError) ? '?error=service_unavailable' : ''}`)
  }

  const serviceClient = createServiceClient()

  // Cek apakah profile sudah ada
  const { data: existingProfile, error: profileError } = await serviceClient
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    console.error('Gagal baca profil:', profileError.message)
    return NextResponse.redirect(`${origin}/login?error=service_unavailable`)
  }

  // Halaman utama yang memilih tujuan sesuai izin
  if (existingProfile) return NextResponse.redirect(`${origin}/`)

  // Profile belum ada — buat baru berdasarkan metadata
  const meta       = user.user_metadata ?? {}
  const namaLengkap = meta.nama_lengkap || user.email || 'Pengguna Baru'

  if (meta.is_workspace_creator) {
    // Atomik: workspace, role Super Admin, profil, dan periode aktif dibuat bersama atau tidak sama sekali
    const { data: slug, error: wsError } = await serviceClient.rpc('buat_workspace', {
      p_user_id:      user.id,
      p_nama:         String(meta.pending_workspace_name ?? ''),
      p_slug:         String(meta.pending_workspace_slug ?? ''),
      p_nama_lengkap: String(namaLengkap),
      p_email:        user.email ?? null,
    })

    if (wsError) {
      console.error('Gagal buat workspace:', wsError.message)
      return NextResponse.redirect(`${origin}/login?error=workspace_failed`)
    }

    return NextResponse.redirect(`${origin}/w/${slug}`)
  }

  // User biasa — buat profile tanpa workspace
  const { error: insertError } = await serviceClient.from('profiles').insert({
    id:           user.id,
    id_workspace: null,
    nama_lengkap: namaLengkap,
    role:         'PETUGAS_LAPANGAN',
    email:        user.email,
  })
  // 23505: link dibuka dua kali, profilnya sudah ada
  if (insertError && insertError.code !== '23505') {
    console.error('Gagal buat profil:', insertError.message)
    return NextResponse.redirect(`${origin}/login?error=service_unavailable`)
  }

  return NextResponse.redirect(`${origin}/waiting`)
}
