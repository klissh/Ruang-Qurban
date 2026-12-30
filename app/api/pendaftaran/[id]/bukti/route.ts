import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, requireApiAccess } from '@/lib/access'
import { BUCKET_BUKTI } from '@/lib/daftar'
import { createServiceClient } from '@/lib/supabase/server'

// GET: tautan foto bukti transfer yang berlaku 5 menit
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { id } = await params
  const tidakAda = () => NextResponse.json({ error: 'Bukti transfer tidak ditemukan' }, { status: 404 })
  if (!z.uuid().safeParse(id).success) return tidakAda()

  // Kepemilikan diperiksa dengan sesi pengguna (RLS) sebelum service_role menandatangani tautan
  const { data, error } = await access.supabase
    .from('pendaftaran_masuk').select('bukti_bayar_path').eq('id', id).eq('id_workspace', access.workspaceId).maybeSingle()
  if (error) return dbErrorResponse(error, 'Gagal membaca pendaftaran')
  if (!data?.bukti_bayar_path) return tidakAda()

  const { data: tautan, error: gagal } = await createServiceClient()
    .storage.from(BUCKET_BUKTI).createSignedUrl(data.bukti_bayar_path, 300)
  if (gagal) {
    console.error('[storage]', gagal.message)
    return NextResponse.json({ error: 'Foto bukti belum bisa dibuka. Coba lagi.' }, { status: 503 })
  }
  return NextResponse.json({ url: tautan.signedUrl }, { headers: { 'Cache-Control': 'no-store' } })
}
