import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'

const schema = z.discriminatedUnion('aksi', [
  z.object({ aksi: z.literal('batalkan') }),
  z.object({ aksi: z.literal('batalkan_surplus') }),
  z.object({ aksi: z.literal('ubah'), kode_item: z.string().min(1).max(50) }),
])
const tolak = (error: string, status: number) => NextResponse.json({ error }, { status })

// PATCH: ganti atau batalkan satu permintaan, atau kembalikan bagian surplusnya ke antrean
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return tolak('Permintaan tidak ditemukan', 404)
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { supabase, workspaceId } = access

  const { data: lama, error: bacaError } = await supabase
    .from('permintaan_bagian').select('id_jamaah, kode_item').eq('id', id).eq('id_workspace', workspaceId).neq('status', 'DIBATALKAN').maybeSingle()
  if (bacaError) return dbErrorResponse(bacaError, 'Gagal membaca permintaan')
  if (!lama) return tolak('Permintaan tidak ditemukan atau sudah dibatalkan', 404)

  if (body.aksi === 'batalkan_surplus') {
    const { data, error } = await supabase.rpc('batalkan_surplus_item', { p_permintaan_id: id })
    if (error) return dbErrorResponse(error, 'Gagal mengembalikan ke antrean')
    return data ? NextResponse.json({ success: true }) : tolak('Permintaan ini tidak memakai bagian dari sapi lain', 409)
  }
  if (body.aksi === 'batalkan') {
    const { data, error } = await supabase.from('permintaan_bagian').update({ status: 'DIBATALKAN' }).eq('id', id).select('id')
    if (error) return dbErrorResponse(error, 'Gagal membatalkan permintaan')
    return data.length ? NextResponse.json({ success: true }) : tolak('Periode sudah diarsipkan, permintaan tidak bisa diubah', 409)
  }
  const { data: milik, error } = await supabase
    .from('permintaan_bagian').select('kode_item').eq('id_jamaah', lama.id_jamaah).neq('status', 'DIBATALKAN')
  if (error) return dbErrorResponse(error, 'Gagal membaca permintaan')
  const kode = new Set(milik.map((m) => m.kode_item === lama.kode_item ? body.kode_item : m.kode_item))
  const { error: ubahError } = await supabase.rpc('atur_permintaan_jamaah', { p_id_jamaah: lama.id_jamaah, p_kode: [...kode] })
  if (ubahError) return dbErrorResponse(ubahError, 'Gagal mengubah permintaan')
  return NextResponse.json({ success: true })
}
