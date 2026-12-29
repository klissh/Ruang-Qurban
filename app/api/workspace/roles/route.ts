import { NextRequest, NextResponse } from 'next/server'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { roleSchema } from './schema'

// GET — list roles workspace
export async function GET() {
  const { access, response } = await requireApiAccess('anggota')
  if (response) return response

  const { data: roles, error } = await access.supabase
    .from('workspace_roles')
    .select('id, nama, permissions, is_super_admin, created_at')
    .eq('workspace_id', access.workspaceId)
    .order('created_at')

  if (error) return dbErrorResponse(error, 'Gagal mengambil daftar role')
  return NextResponse.json({ roles })
}

// POST — buat role baru
export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, roleSchema)
  if (invalid) return invalid

  const { data: role, error } = await access.supabase
    .from('workspace_roles')
    .insert({ workspace_id: access.workspaceId, ...body })
    .select()
    .single()

  if (error) return dbErrorResponse(error, 'Gagal membuat role')
  return NextResponse.json({ role })
}
