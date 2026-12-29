import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/server'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { tolakUbahAnggota } from '@/lib/anggota'

const schema = z.object({ user_id: z.uuid() })

export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('manajemen_anggota')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const service = createServiceClient()

  const ditolak = await tolakUbahAnggota(service, access, body.user_id)
  if (ditolak) return ditolak

  // Keluarkan dari workspace, termasuk custom role-nya
  const { error } = await service
    .from('profiles')
    .update({ id_workspace: null, role: 'PETUGAS_LAPANGAN', workspace_role_id: null })
    .eq('id', body.user_id)
    .eq('id_workspace', access.workspaceId)

  if (error) return dbErrorResponse(error, 'Gagal menghapus anggota')

  return NextResponse.json({ success: true })
}
