import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, layananOffline, parseBody, requireApiAccess } from '@/lib/access'

const schema = z.object({
  tahun: z.number('Tahun tidak valid').int().min(2020, 'Tahun tidak valid').max(2100, 'Tahun tidak valid'),
  nama_event: z.string().trim().max(255).nullish(),
})

// GET /api/periode — ambil semua periode di workspace (termasuk arsip)
export async function GET() {
  const { access, response } = await requireApiAccess('anggota')
  if (response) return response

  const { data, error } = await access.supabase
    .from('periode_qurban')
    .select('*')
    .eq('id_workspace', access.workspaceId)
    .order('tahun', { ascending: false })

  if (error) return dbErrorResponse(error, 'Gagal mengambil daftar periode')
  return NextResponse.json({ data })
}

// POST /api/periode — buat periode baru (SUPER_ADMIN only)
export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  // Panggil DB function (sudah handle validasi tidak boleh ada periode aktif)
  const { data, error } = await access.supabase.rpc('buat_periode_baru', {
    p_tahun: body.tahun,
    p_nama_event: body.nama_event || null,
  })

  if (error) {
    if (!error.code) return layananOffline()
    const pesan = error.code === '23505' ? `Periode tahun ${body.tahun} sudah ada` : error.message
    return NextResponse.json({ error: pesan }, { status: 400 })
  }

  // Ambil data periode yang baru dibuat
  const { data: periode } = await access.supabase
    .from('periode_qurban')
    .select('*')
    .eq('id', data)
    .single()

  return NextResponse.json({ periode })
}
