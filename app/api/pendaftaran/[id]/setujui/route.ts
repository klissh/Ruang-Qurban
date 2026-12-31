import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { gagalDiproses, rupiahSchema } from '@/lib/daftar'
import { amankanWa, kabariDisetujui } from '@/lib/notifikasi'
import { galatBayar, jumlahPenanggung, tagihanTersimpan } from '@/lib/pendaftaran'
import type { Paket } from '@/types'

const schema = z.object({
  mode_penempatan: z.enum(['BARU', 'EKSISTING']),
  id_hewan_target: z.uuid().nullish(), // hanya untuk EKSISTING
  status_bayar: z.enum(['LUNAS', 'DP', 'BELUM_BAYAR']),
  nominal_terbayar: rupiahSchema, // uang seluruh rombongan; dicocokkan dengan tagihan oleh galatBayar()
  kirim_wa: z.boolean(),
}).refine((b) => b.mode_penempatan === 'BARU' || b.id_hewan_target, { path: ['id_hewan_target'], message: 'Pilih hewan tujuan' })

interface Hasil {
  nama_lengkap: string // pendaftar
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

  const { data: d, error: bacaErr } = await access.supabase
    .from('pendaftaran_masuk').select('jumlah_slot, total_tagihan_snapshot, paket_qurban(pola_paket, model_harga, max_slot, harga)')
    .eq('id', id).eq('id_workspace', access.workspaceId).eq('status', 'MENUNGGU').maybeSingle()
  if (bacaErr) return dbErrorResponse(bacaErr, 'Gagal membaca tagihan')
  if (!d) return gagalDiproses(access, id)
  const paket = d.paket_qurban as unknown as Paket
  const galat = galatBayar(body.status_bayar, body.nominal_terbayar, tagihanTersimpan(paket, d), jumlahPenanggung(paket, d.jumlah_slot))
  if (galat) return NextResponse.json({ error: galat }, { status: 400 })

  const { data, error } = await access.supabase.rpc('setujui_pendaftaran', {
    p_id: id, p_id_hewan: body.mode_penempatan === 'EKSISTING' ? body.id_hewan_target : null, p_status_bayar: body.status_bayar, p_terbayar: body.nominal_terbayar,
  })
  if (error?.code === '23505')
    return NextResponse.json({ error: 'Nomor hewan baru saja dipakai panitia lain. Coba setujui lagi.' }, { status: 409 })
  if (error) return dbErrorResponse(error, 'Pendaftaran belum disetujui')
  if (!data) return gagalDiproses(access, id)

  const hasil = data as Hasil
  // Ditunggu supaya panitia tahu bila gagal. Persetujuannya sudah tersimpan, jadi tidak ikut batal.
  const wa = body.kirim_wa ? await amankanWa(kabariDisetujui(access, id, request.nextUrl.origin), id, hasil.nama_lengkap) : undefined
  return NextResponse.json({
    jamaah: hasil.jamaah.map(({ nama, kode_jamaah, kode_resi, kode_publik }) => ({ nama, kode_jamaah, kode_resi, kode_publik })),
    wa,
  })
}
