import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { dbErrorResponse, layananOffline } from '@/lib/access'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug')?.trim().toLowerCase()
  if (!slug) return NextResponse.json({ available: false })
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('workspaces')
    .select('id')
    .eq('slug', slug)
    .maybeSingle()
  if (error) {
    dbErrorResponse(error, 'check-slug')
    return layananOffline()
  }
  return NextResponse.json({ available: !data })
}
