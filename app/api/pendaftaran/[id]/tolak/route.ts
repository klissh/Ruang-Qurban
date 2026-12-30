import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { BUCKET_BUKTI, gagalDiproses } from '@/lib/daftar'
import { createServiceClient } from '@/lib/supabase/server'

const schema = z.object({ alasan_tolak: z.string().trim().min(3, 'Tulis alasan penolakan').max(500, 'Maksimal 500 karakter') })

// POST: tolak pendaftaran. Datanya tetap tersimpan sebagai catatan, foto buktinya dihapus untuk menghemat storage.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: 'Pendaftaran tidak ditemukan' }, { status: 404 })
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  // diproses_* diisi trigger database
  const { data, error } = await access.supabase
    .from('pendaftaran_masuk')
    .update({ status: 'DITOLAK', alasan_tolak: body.alasan_tolak })
    .eq('id', id)
    .eq('id_workspace', access.workspaceId)
    .eq('status', 'MENUNGGU')
    .select('bukti_bayar_path')
  if (error) return dbErrorResponse(error, 'Gagal menolak pendaftaran')
  if (!data.length) return gagalDiproses(access, id)

  const path = data[0].bukti_bayar_path
  if (path) {
    // Service role: panitia tidak punya akses ke bucket maupun izin mengubah kolom path
    const service = createServiceClient()
    const { error: gagalHapus } = await service.storage.from(BUCKET_BUKTI).remove([path])
    // Path hanya dikosongkan bila fotonya benar-benar terhapus, supaya foto yang tertinggal masih bisa dilacak
    const { error: gagalPath } = gagalHapus ? { error: gagalHapus }
      : await service.from('pendaftaran_masuk').update({ bukti_bayar_path: null }).eq('id', id)
    if (gagalPath) console.error('[storage] foto bukti pendaftaran', id, gagalPath.message)
  }
  return NextResponse.json({ success: true })
}
