import { NextResponse } from 'next/server'
import { layananOffline, requireApiAccess } from '@/lib/access'

// POST /api/periode/arsipkan — tutup & arsipkan periode aktif (SUPER_ADMIN only)
export async function POST() {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response

  // DB function handle validasi + update atomik
  const { data: periode_id, error } = await access.supabase.rpc('arsipkan_periode_aktif')

  if (error) return error.code ? NextResponse.json({ error: error.message }, { status: 400 }) : layananOffline()

  return NextResponse.json({ success: true, periode_id })
}
