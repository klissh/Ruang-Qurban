import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, layananOffline, pesanZod, requireApiAccess } from '@/lib/access'
import { permintaanHewan } from '@/lib/permintaanDb'

const TOKEN = /^[0-9a-f]{24}$/i
const schema = z.object({ token: z.string().trim().max(64).regex(/^[\w-]+$/, 'Kode QR tidak dikenal') })

const HEWAN = 'id, kode_resi, jenis_hewan, status'

// GET: isi QR (atau kode tercetak yang diketik) menjadi data hewan atau jamaah di masjid petugas
export async function GET(request: NextRequest) {
  const { access, response } = await requireApiAccess('anggota')
  if (response) return response
  const { supabase, workspaceId, permissions } = access
  const lihat = (p: keyof typeof permissions) => permissions[p] !== 'none'
  if (!lihat('status') && !lihat('pengantaran') && !lihat('data_hewan'))
    return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })

  const hasil = schema.safeParse({ token: request.nextUrl.searchParams.get('token') ?? '' })
  if (!hasil.success) return NextResponse.json({ error: pesanZod(hasil.error) }, { status: 400 })
  const { token } = hasil.data
  const pakaiToken = TOKEN.test(token)

  // Alamat dan nomor HP hanya untuk yang bertugas mengantar atau mengelola data
  const JAMAAH = 'id, kode_jamaah, nama_lengkap, atas_nama, metode_ambil, catatan_khusus, status_antar, waktu_antar, diantar_oleh, sudah_dipacking, waktu_packing, dipacking_oleh'
    + (lihat('pengantaran') || lihat('data_hewan') ? ', no_hp, alamat_lengkap' : '')

  const { data: periode, error: periodeError } = await supabase
    .from('periode_qurban').select('id').eq('id_workspace', workspaceId).eq('status', 'aktif').maybeSingle()
  if (periodeError) return dbErrorResponse(periodeError, 'Gagal membaca periode')

  if (periode) {
    const cari = (tabel: 'hewan' | 'jamaah', kolom: string, kolomKode: string) => supabase
      .from(tabel)
      .select(kolom)
      .eq(pakaiToken ? 'qr_token' : kolomKode, pakaiToken ? token.toLowerCase() : token.toUpperCase())
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle<Record<string, unknown>>()
    const [hewan, jamaah] = await Promise.all([
      cari('hewan', `${HEWAN}, bagian_terverifikasi, dipanggil_pada`, 'kode_resi'),
      cari('jamaah', `${JAMAAH}, hewan(${HEWAN})`, 'kode_jamaah'),
    ])
    const error = hewan.error ?? jamaah.error
    if (error) return dbErrorResponse(error, 'Gagal mencari kode QR')

    // Kambing: kode hewan dan kode jamaahnya sama, jadi hewan didahulukan dan jamaahnya ikut di dalam
    if (hewan.data) {
      const [{ data: isi, error: isiError }, minta] = await Promise.all([supabase
        .from('jamaah')
        .select(JAMAAH)
        .eq('id_hewan', hewan.data.id as string)
        .is('deleted_at', null)
        .order('kode_jamaah')
        .returns<{ id: string }[]>(),
      permintaanHewan(access, hewan.data.id as string).catch(() => null)])
      if (isiError) return dbErrorResponse(isiError, 'Gagal membaca daftar jamaah')
      if (!minta) return layananOffline()
      return NextResponse.json({ tipe: 'hewan', data: { ...hewan.data, jamaah: isi.map((j) => ({ ...j, permintaan: minta.per.get(j.id) })), titipan: minta.titipan } })
    }
    if (jamaah.data) {
      const milik = jamaah.data.hewan as { id: string } | null
      const minta = milik && await permintaanHewan(access, milik.id).catch(() => null)
      if (milik && !minta) return layananOffline()
      return NextResponse.json({ tipe: 'jamaah', data: { ...jamaah.data, permintaan: minta?.per.get(jamaah.data.id as string) } })
    }
  }
  return NextResponse.json({ error: 'Kode tidak ditemukan di masjid ini pada periode aktif' }, { status: 404 })
}
