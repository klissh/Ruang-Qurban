import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { BAGIAN_HEWAN } from '@/types'

const schema = z.object({ id_hewan: z.uuid(), bagian: z.enum(BAGIAN_HEWAN), nilai: z.boolean() })

// PATCH: centang satu bagian hewan di station Pengulitan. Tidak mengubah status, jadi tidak ada WhatsApp.
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('status')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const { data, error } = await access.supabase
    .rpc('tandai_bagian', { p_hewan: body.id_hewan, p_bagian: body.bagian, p_nilai: body.nilai })
  if (error) return dbErrorResponse(error, 'Gagal menyimpan checklist bagian')
  if (!data)
    return NextResponse.json({ error: 'Checklist tidak bisa diubah: hewan tidak sedang di tahap Pengulitan' }, { status: 409 })
  return NextResponse.json({ bagian_terverifikasi: data })
}
