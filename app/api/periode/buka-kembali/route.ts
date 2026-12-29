import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { layananOffline, parseBody, requireApiAccess } from '@/lib/access'

const schema = z.object({ periode_id: z.uuid() })

// POST /api/periode/buka-kembali — buka arsip periode tertentu (SUPER_ADMIN only)
export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const { error } = await access.supabase.rpc('buka_kembali_arsip', { p_periode_id: body.periode_id })

  if (error) return error.code ? NextResponse.json({ error: error.message }, { status: 400 }) : layananOffline()

  return NextResponse.json({ success: true })
}
