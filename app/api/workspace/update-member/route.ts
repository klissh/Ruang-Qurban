import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/server'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { ambilRoleTujuan, tolakUbahAnggota } from '@/lib/anggota'

const schema = z.object({ user_id: z.uuid(), workspace_role_id: z.uuid() })

export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('manajemen_anggota')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { user_id, workspace_role_id } = body

  const service = createServiceClient()

  const ditolak = await tolakUbahAnggota(service, access, user_id)
  if (ditolak) return ditolak
  const { customRole, role, response: roleDitolak } = await ambilRoleTujuan(service, access, workspace_role_id)
  if (roleDitolak) return roleDitolak

  const { error } = await service
    .from('profiles')
    .update({ workspace_role_id, role })
    .eq('id', user_id)
    .eq('id_workspace', access.workspaceId)

  if (error) return dbErrorResponse(error, 'Gagal mengubah role anggota')

  return NextResponse.json({ success: true, role, workspace_role: customRole })
}
