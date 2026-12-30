import { after, NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { gagalDiproses, rupiahSchema } from '@/lib/daftar'
import { buildPesanDisetujui, sendWhatsApp } from '@/lib/fonnte'

const schema = z.object({
  id_hewan: z.uuid().nullable(), // null = buat hewan baru
  status_bayar: z.enum(['LUNAS', 'DP']),
  nominal_terbayar: rupiahSchema.min(1, 'Isi nominal yang diterima'),
  kirim_wa: z.boolean(),
})

interface Hasil {
  id_jamaah: string; kode_jamaah: string | null; nama_lengkap: string; no_hp: string
  id_hewan: string; kode_resi: string; kode_publik: string
}

// POST: setujui pendaftaran, tempatkan jamaah, dan catat pembayarannya dalam satu transaksi
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: 'Pendaftaran tidak ditemukan' }, { status: 404 })
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const { data, error } = await access.supabase.rpc('setujui_pendaftaran', {
    p_id: id, p_id_hewan: body.id_hewan, p_status_bayar: body.status_bayar, p_terbayar: body.nominal_terbayar,
  })
  if (error?.code === '23505')
    return NextResponse.json({ error: 'Nomor hewan baru saja dipakai panitia lain. Coba setujui lagi.' }, { status: 409 })
  if (error) return dbErrorResponse(error, 'Pendaftaran belum disetujui')
  if (!data) return gagalDiproses(access, id)

  const jamaah = data as Hasil
  const kirim = body.kirim_wa && !!process.env.FONNTE_TOKEN && !access.workspace.is_demo
  if (kirim) {
    after(() => sendWhatsApp({
      target: jamaah.no_hp,
      demo: access.workspace.is_demo,
      message: buildPesanDisetujui({
        namaJamaah: jamaah.nama_lengkap,
        kodeResi: jamaah.kode_resi,
        kodeJamaah: jamaah.kode_jamaah,
        kodePublik: jamaah.kode_publik,
        namaWorkspace: access.workspace.nama,
        baseUrl: process.env.NEXT_PUBLIC_BASE_URL ?? request.nextUrl.origin,
        lunas: body.status_bayar === 'LUNAS',
        terbayar: body.nominal_terbayar,
      }),
    }))
  }
  return NextResponse.json({
    kode_resi: jamaah.kode_resi, kode_jamaah: jamaah.kode_jamaah, kode_publik: jamaah.kode_publik, wa_dikirim: kirim,
  })
}
