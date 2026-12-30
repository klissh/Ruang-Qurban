import { NextResponse } from 'next/server'
import { dbErrorResponse, layananOffline } from '@/lib/access'
import { getUserBerbatas } from '@/lib/supabase/fetch'
import { createClient, createServiceClient } from '@/lib/supabase/server'

// POST: pasang pengunjung anonim ke workspace demo sebagai "Demo Pengunjung" (baca saja)
export async function POST() {
  const { user, offline } = await getUserBerbatas(await createClient())
  if (offline) return layananOffline()
  if (!user) return NextResponse.json({ error: 'Sesi demo belum dibuat' }, { status: 401 })
  // Akun sungguhan tidak pernah dimasukkan ke demo; database memeriksanya sekali lagi
  if (!user.is_anonymous) return NextResponse.json({ error: 'Anda sudah masuk dengan akun sendiri' }, { status: 403 })

  const { data: slug, error } = await createServiceClient().rpc('pasang_profil_demo', { p_user_id: user.id })
  if (error?.code === 'P0002') return NextResponse.json({ error: 'Demo sedang disiapkan. Coba lagi nanti.' }, { status: 503 })
  if (error) return dbErrorResponse(error, 'Demo gagal dibuka')
  return NextResponse.json({ slug })
}
