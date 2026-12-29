import { NextRequest, NextResponse } from 'next/server'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { roleSchema } from '../schema'

type Params = { params: Promise<{ id: string }> }

const tidakBisa = () =>
  NextResponse.json({ error: 'Role tidak ditemukan, atau role Super Admin yang tidak bisa diubah' }, { status: 404 })

// PUT — update role
export async function PUT(request: NextRequest, { params }: Params) {
  const { id } = await params
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, roleSchema)
  if (invalid) return invalid

  const { data: role, error } = await access.supabase
    .from('workspace_roles')
    .update(body)
    .eq('id', id)
    .eq('workspace_id', access.workspaceId)
    .eq('is_super_admin', false)
    .select()
    .maybeSingle()

  if (error) return dbErrorResponse(error, 'Gagal mengubah role')
  if (!role) return tidakBisa()
  return NextResponse.json({ role })
}

// DELETE — hapus role
export async function DELETE(_request: NextRequest, { params }: Params) {
  const { id } = await params
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { supabase, workspaceId } = access

  // Anggota yang role-nya dihapus akan kehilangan semua akses, jadi tolak dulu
  const { count, error: hitungErr } = await supabase
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('id_workspace', workspaceId)
    .eq('workspace_role_id', id)
  if (hitungErr) return dbErrorResponse(hitungErr, 'Gagal memeriksa pemakaian role')
  if (count)
    return NextResponse.json({ error: `Role masih dipakai ${count} anggota. Pindahkan mereka ke role lain dulu.` }, { status: 409 })

  const { data, error } = await supabase
    .from('workspace_roles')
    .delete()
    .eq('id', id)
    .eq('workspace_id', workspaceId)
    .eq('is_super_admin', false)
    .select('id')

  if (error) return dbErrorResponse(error, 'Gagal menghapus role')
  if (!data.length) return tidakBisa()
  return NextResponse.json({ success: true })
}
