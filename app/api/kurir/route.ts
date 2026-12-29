import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'

const KOLOM = 'id, nama, no_hp, created_at'

const kurirSchema = z.object({
  nama: z.string().trim().min(1, 'Nama kurir wajib diisi').max(255),
  no_hp: z.string().trim().max(20, 'No. HP maksimal 20 karakter').nullish(),
})

// GET — list semua kurir di workspace
export async function GET() {
  const { access, response } = await requireApiAccess('anggota')
  if (response) return response

  const { data, error } = await access.supabase
    .from('kurir')
    .select(KOLOM)
    .eq('id_workspace', access.workspaceId)
    .order('nama')

  if (error) return dbErrorResponse(error, 'Gagal mengambil daftar kurir')
  return NextResponse.json({ kurir: data })
}

// POST — tambah kurir baru (SUPER_ADMIN only)
export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, kurirSchema)
  if (invalid) return invalid

  const { data, error } = await access.supabase
    .from('kurir')
    .insert({ id_workspace: access.workspaceId, nama: body.nama, no_hp: body.no_hp || null })
    .select(KOLOM)
    .single()

  if (error) return dbErrorResponse(error, 'Gagal menambah kurir')
  return NextResponse.json({ kurir: data })
}

// PATCH — update nama/no_hp kurir (SUPER_ADMIN only)
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, kurirSchema.extend({ id: z.uuid() }))
  if (invalid) return invalid

  const { data, error } = await access.supabase
    .from('kurir')
    .update({ nama: body.nama, no_hp: body.no_hp || null })
    .eq('id', body.id)
    .eq('id_workspace', access.workspaceId)
    .select(KOLOM)
    .single()

  if (error) return dbErrorResponse(error, 'Gagal mengupdate kurir')
  return NextResponse.json({ kurir: data })
}

// DELETE — hapus kurir (SUPER_ADMIN only)
export async function DELETE(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response

  const id = request.nextUrl.searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id wajib diisi' }, { status: 400 })

  const { error } = await access.supabase.from('kurir').delete().eq('id', id).eq('id_workspace', access.workspaceId)
  if (error) return dbErrorResponse(error, 'Gagal menghapus kurir')
  return NextResponse.json({ success: true })
}
