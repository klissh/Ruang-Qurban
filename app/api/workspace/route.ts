import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { rupiahSchema } from '@/lib/daftar'

const schema = z.object({
  nama: z.string().trim().min(3, 'Minimal 3 huruf').max(255),
  pendaftaran_dibuka: z.boolean(),
  harga_sapi_a: rupiahSchema.nullable(),
  harga_sapi_b: rupiahSchema.nullable(),
  harga_kambing: rupiahSchema.nullable(),
  info_rekening: z.string().trim().max(1000, 'Maksimal 1.000 karakter').transform((t) => t || null),
  catatan_pendaftaran: z.string().trim().max(2000, 'Maksimal 2.000 karakter').transform((t) => t || null),
}).partial().refine((b) => Object.keys(b).length > 0, 'Tidak ada yang diubah')

// PATCH: ganti nama masjid atau pengaturan pendaftaran online; hanya kolom yang dikirim. Slug tetap, jadi alamat dashboard tidak berubah.
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const { data, error } = await access.supabase
    .from('workspaces')
    .update(body)
    .eq('id', access.workspaceId)
    .select('nama, pendaftaran_dibuka, harga_sapi_a, harga_sapi_b, harga_kambing, info_rekening, catatan_pendaftaran')
  if (error) return dbErrorResponse(error, 'Gagal menyimpan pengaturan masjid')
  if (!data.length) return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })
  return NextResponse.json({ success: true, ...data[0] })
}
