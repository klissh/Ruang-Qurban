import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { gagalDiproses } from '@/lib/daftar'

const schema = z.object({ alasan_tolak: z.string().trim().min(3, 'Tulis alasan penolakan').max(500, 'Maksimal 500 karakter') })

// POST: tolak pendaftaran. Data dan fotonya tetap tersimpan sebagai catatan.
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
    .select('id')
  if (error) return dbErrorResponse(error, 'Gagal menolak pendaftaran')
  if (!data.length) return gagalDiproses(access, id)
  return NextResponse.json({ success: true })
}
