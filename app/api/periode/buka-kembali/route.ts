import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'

const schema = z.object({ periode_id: z.uuid() })

// POST /api/periode/buka-kembali — buka arsip periode tertentu (SUPER_ADMIN only)
export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const { error } = await access.supabase.rpc('buka_kembali_arsip', { p_periode_id: body.periode_id })

  if (error) return dbErrorResponse(error, 'Gagal membuka kembali arsip')

  return NextResponse.json({ success: true })
}
