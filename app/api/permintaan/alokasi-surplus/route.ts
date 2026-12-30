import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'

const schema = z.object({ hanya_sapi_penuh: z.boolean().default(true) })

// POST: berikan sisa bagian Sapi A ke antrean cadangan, urut siapa yang lebih dulu meminta
export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { supabase, workspaceId } = access

  const { data: periode, error: periodeError } = await supabase
    .from('periode_qurban').select('id').eq('id_workspace', workspaceId).eq('status', 'aktif').maybeSingle()
  if (periodeError) return dbErrorResponse(periodeError, 'Gagal membaca periode')
  if (!periode) return NextResponse.json({ error: 'Tidak ada periode aktif' }, { status: 409 })

  const { data, error } = await supabase.rpc('alokasi_cadangan_surplus', {
    p_workspace_id: workspaceId, p_periode_id: periode.id, p_hanya_sapi_penuh: body.hanya_sapi_penuh,
  })
  if (error) return dbErrorResponse(error, 'Gagal membagikan sisa stok')
  return NextResponse.json(data)
}
