import { NextResponse } from 'next/server'
import { dbErrorResponse, requireApiAccess } from '@/lib/access'

// POST /api/periode/arsipkan — tutup & arsipkan periode aktif (SUPER_ADMIN only)
export async function POST() {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response

  // DB function handle validasi + update atomik
  const { data: periode_id, error } = await access.supabase.rpc('arsipkan_periode_aktif')

  if (error) return dbErrorResponse(error, 'Gagal mengarsipkan periode')

  return NextResponse.json({ success: true, periode_id })
}
