import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'

const schema = z.object({
  ids: z.array(z.uuid()).min(1, 'ids wajib diisi').max(500),
  status_antar: z.enum(['BELUM_DIANTAR', 'SEDANG_DIANTAR', 'SUDAH_DIANTAR', 'GAGAL_DIANTAR']),
  diantar_oleh: z.string().trim().max(255).nullish(),
  keterangan_gagal: z.string().trim().max(500).nullish(),
})

export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('pengantaran')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { ids, status_antar, diantar_oleh, keterangan_gagal } = body

  const updateData: Record<string, string | null> = {
    status_antar,
    // waktu_antar: kosong jika BELUM_DIANTAR, isi timestamp untuk semua status lain
    waktu_antar: status_antar === 'BELUM_DIANTAR' ? null : new Date().toISOString(),
    // keterangan_gagal: isi jika GAGAL_DIANTAR, kosongkan untuk status lain
    keterangan_gagal: (status_antar === 'GAGAL_DIANTAR' && keterangan_gagal) || null,
  }
  if (diantar_oleh !== undefined) updateData.diantar_oleh = diantar_oleh || null

  const { data, error } = await access.supabase
    .from('jamaah')
    .update(updateData)
    .in('id', ids)
    .eq('id_workspace', access.workspaceId)
    .is('deleted_at', null)
    .select('id, kode_jamaah, status_antar, waktu_antar, diantar_oleh, keterangan_gagal')

  if (error) return dbErrorResponse(error, 'Gagal memperbarui status pengantaran')

  return NextResponse.json({ success: true, updated: data })
}
