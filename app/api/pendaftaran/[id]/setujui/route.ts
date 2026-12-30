import { after, NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { gagalDiproses, rupiahSchema } from '@/lib/daftar'
import { buildPesanDisetujui, sendWhatsApp } from '@/lib/fonnte'
import { galatBayar, totalTagihan } from '@/lib/pendaftaran'

const schema = z.object({
  mode_penempatan: z.enum(['BARU', 'EKSISTING']),
  id_hewan_target: z.uuid().nullish(), // hanya untuk EKSISTING
  status_bayar: z.enum(['LUNAS', 'DP', 'BELUM_BAYAR']),
  nominal_terbayar: rupiahSchema, // uang seluruh rombongan; dicocokkan dengan tagihan oleh galatBayar()
  kirim_wa: z.boolean(),
}).refine((b) => b.mode_penempatan === 'BARU' || b.id_hewan_target, { path: ['id_hewan_target'], message: 'Pilih hewan tujuan' })

interface Hasil {
  nama_lengkap: string; no_hp: string; kode_pendaftaran: string // pendaftar
  jamaah: { nama: string; kode_jamaah: string | null; kode_resi: string; kode_publik: string }[]
}

// POST: setujui pendaftaran, tempatkan seluruh rombongan, dan catat pembayarannya dalam satu transaksi
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: 'Pendaftaran tidak ditemukan' }, { status: 404 })
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const [{ data: d, error: bacaErr }, { data: harga, error: hargaErr }] = await Promise.all([
    access.supabase.from('pendaftaran_masuk').select('jenis_pilihan, jumlah_slot').eq('id', id).eq('id_workspace', access.workspaceId).eq('status', 'MENUNGGU').maybeSingle(),
    access.supabase.from('workspaces').select('harga_sapi_a, harga_sapi_b, harga_kambing').eq('id', access.workspaceId).single(),
  ])
  if (bacaErr ?? hargaErr) return dbErrorResponse((bacaErr ?? hargaErr)!, 'Gagal membaca tagihan')
  if (!d) return gagalDiproses(access, id)
  const galat = galatBayar(body.status_bayar, body.nominal_terbayar, totalTagihan(harga!, d.jenis_pilihan, d.jumlah_slot), d.jenis_pilihan === 'SAPI_B' ? 1 : d.jumlah_slot)
  if (galat) return NextResponse.json({ error: galat }, { status: 400 })

  const { data, error } = await access.supabase.rpc('setujui_pendaftaran', {
    p_id: id, p_id_hewan: body.mode_penempatan === 'EKSISTING' ? body.id_hewan_target : null, p_status_bayar: body.status_bayar, p_terbayar: body.nominal_terbayar,
  })
  if (error?.code === '23505')
    return NextResponse.json({ error: 'Nomor hewan baru saja dipakai panitia lain. Coba setujui lagi.' }, { status: 409 })
  if (error) return dbErrorResponse(error, 'Pendaftaran belum disetujui')
  if (!data) return gagalDiproses(access, id)

  const hasil = data as Hasil
  const kirim = body.kirim_wa && !!process.env.FONNTE_TOKEN && !access.workspace.is_demo
  if (kirim) {
    after(() => sendWhatsApp({
      target: hasil.no_hp,
      demo: access.workspace.is_demo,
      message: buildPesanDisetujui({
        namaPendaftar: hasil.nama_lengkap,
        kode: hasil.kode_pendaftaran,
        jamaah: hasil.jamaah,
        namaWorkspace: access.workspace.nama,
        baseUrl: process.env.NEXT_PUBLIC_BASE_URL ?? request.nextUrl.origin,
        statusBayar: body.status_bayar,
        terbayar: body.nominal_terbayar,
      }),
    }))
  }
  return NextResponse.json({
    jamaah: hasil.jamaah.map(({ nama, kode_jamaah, kode_resi, kode_publik }) => ({ nama, kode_jamaah, kode_resi, kode_publik })),
    wa_dikirim: kirim,
  })
}
