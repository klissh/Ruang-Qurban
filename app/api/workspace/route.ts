import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'

const schema = z.object({ nama: z.string().trim().min(3, 'Minimal 3 huruf').max(255) })

// PATCH: ganti nama masjid. Slug tetap, jadi alamat dashboard tidak berubah.
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const { data, error } = await access.supabase
    .from('workspaces')
    .update({ nama: body.nama })
    .eq('id', access.workspaceId)
    .select('nama')
  if (error) return dbErrorResponse(error, 'Gagal mengganti nama masjid')
  if (!data.length) return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })
  return NextResponse.json({ success: true, nama: data[0].nama })
}
