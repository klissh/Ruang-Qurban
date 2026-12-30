import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, pesanZod, requireApiAccess } from '@/lib/access'
import { bolehLihatPendaftaran, KOLOM_PENDAFTARAN } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'

const schema = z.object({ status: z.enum(['MENUNGGU', 'DISETUJUI', 'DITOLAK'], 'Status tidak dikenal') })

// GET: antrean pendaftaran online periode aktif, disaring per status
export async function GET(request: NextRequest) {
  const { access, response } = await requireApiAccess('anggota')
  if (response) return response
  if (!bolehLihatPendaftaran(access)) return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })
  const filter = schema.safeParse({ status: request.nextUrl.searchParams.get('status') ?? 'MENUNGGU' })
  if (!filter.success) return NextResponse.json({ error: pesanZod(filter.error) }, { status: 400 })
  const { supabase, workspaceId } = access

  const { data: periode, error: periodeError } = await supabase
    .from('periode_qurban').select('id').eq('id_workspace', workspaceId).eq('status', 'aktif').maybeSingle()
  if (periodeError) return dbErrorResponse(periodeError, 'Gagal membaca periode')
  if (!periode) return NextResponse.json({ data: [] })

  const { data, error } = await fetchAllRows((dari, sampai) => supabase
    .from('pendaftaran_masuk')
    .select(KOLOM_PENDAFTARAN)
    .eq('id_workspace', workspaceId)
    .eq('periode_id', periode.id)
    .eq('status', filter.data.status)
    .order('created_at')
    .order('id')
    .range(dari, sampai))
  if (error) return dbErrorResponse(error, 'Gagal mengambil daftar pendaftaran')
  return NextResponse.json({ data })
}
