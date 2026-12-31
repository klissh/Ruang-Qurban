import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { hpSchema, KOLOM_PAKET, rupiahSchema } from '@/lib/daftar'
import { galatBayar } from '@/lib/pendaftaran'
import { aturPermintaan, tolakKodePanitia } from '@/lib/permintaanDb'
import type { Paket } from '@/types'

const jamaahSchema = z.object({
  nama_lengkap:   z.string().trim().max(255),
  atas_nama:      z.string().trim().max(255).nullish(),
  no_hp:          hpSchema,
  alamat_lengkap: z.string().trim().max(1000).nullish(),
  metode_ambil:   z.enum(['DIANTAR', 'AMBIL_SENDIRI', 'DISEDEKAHKAN']).optional(),
  catatan_khusus: z.string().trim().max(500, 'Catatan internal maksimal 500 karakter').nullish(),
  permintaan_kode: z.array(z.string().max(50)).max(20).optional(), // daftar lengkapnya; tidak dikirim = jangan disentuh
})
// Baris form yang namanya kosong diabaikan
const daftarSchema = z.array(jamaahSchema)
  .transform((list) => list.filter((j) => j.nama_lengkap))
  .refine((list) => list.length >= 1, 'Minimal 1 nama jamaah wajib diisi')

const tambahKeHewanSchema = z.object({ id_hewan: z.uuid(), jamaah: daftarSchema })
const hewanBaruSchema = z.object({ id_paket: z.uuid(), jamaah: daftarSchema })

const editSchema = jamaahSchema.extend({
  id: z.uuid(),
  nama_lengkap: z.string().trim().min(1, 'wajib diisi').max(255),
  nominal_tagihan: rupiahSchema.optional(),
  nominal_terbayar: rupiahSchema.optional(),
  status_bayar: z.enum(['BELUM_BAYAR', 'DP', 'LUNAS']).optional(),
})
const pindahSchema = z.object({ id_jamaah: z.uuid(), id_hewan_baru: z.uuid() })

// RLS menolak dengan 0 baris, bukan error
const tidakBisaDiubah = () =>
  NextResponse.json({ error: 'Jamaah tidak ditemukan atau periodenya sudah diarsipkan' }, { status: 404 })

type JamaahInput = z.infer<typeof jamaahSchema>

const isiJamaah = (j: JamaahInput) => ({
  nama_lengkap: j.nama_lengkap,
  atas_nama: j.atas_nama || null,
  no_hp: j.no_hp || null,
  alamat_lengkap: j.alamat_lengkap || null,
  // Tidak dikirim (undefined) berarti jangan disentuh saat mengedit
  metode_ambil: j.metode_ambil,
  catatan_khusus: j.catatan_khusus === undefined ? undefined : j.catatan_khusus || null,
})

/** `isi` = jumlah nama yang sudah ada. Biaya sapi titipan dicatat sekali, di nama pertama. */
function barisJamaah(list: JamaahInput[], paket: Pick<Paket, 'harga' | 'pola_paket'>, isi: number, id_hewan: string, id_workspace: string, periode_id: string) {
  const sekarang = Date.now()
  return list.map((j, i) => ({
    ...isiJamaah(j),
    metode_ambil: j.metode_ambil ?? 'DIANTAR',
    nominal_tagihan: paket.pola_paket === 'SAPI_TITIP' && isi + i > 0 ? 0 : paket.harga,
    id_workspace,
    periode_id,
    id_hewan,
    // Urutan isian formulir tetap terbaca dari created_at
    created_at: new Date(sekarang + i).toISOString(),
  }))
}

export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, z.union([tambahKeHewanSchema, hewanBaruSchema]))
  if (invalid) return invalid
  const { supabase, workspaceId } = access

  // Ambil periode aktif — wajib ada sebelum insert data apapun
  const { data: periodeAktif, error: periodeErr } = await supabase
    .from('periode_qurban')
    .select('id')
    .eq('id_workspace', workspaceId)
    .eq('status', 'aktif')
    .maybeSingle()

  if (periodeErr) return dbErrorResponse(periodeErr, 'Gagal membaca periode aktif')
  if (!periodeAktif)
    return NextResponse.json({ error: 'Tidak ada periode aktif. Buat periode baru terlebih dahulu.' }, { status: 409 })

  const periodeId = periodeAktif.id

  // ── Mode B: tambah jamaah ke hewan yang sudah ada ──
  if ('id_hewan' in body) {
    const { id_hewan, jamaah } = body

    const { data: hewan, error: hewanErr } = await supabase
      .from('hewan')
      .select('id, jenis_hewan, kode_resi, paket_qurban(harga, pola_paket)')
      .eq('id', id_hewan)
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periodeId)
      .is('deleted_at', null)
      .maybeSingle()

    if (hewanErr) return dbErrorResponse(hewanErr, 'Gagal membaca data hewan')
    if (!hewan) return NextResponse.json({ error: 'Hewan tidak ditemukan' }, { status: 404 })

    const tolak = await tolakKodePanitia(access, hewan.jenis_hewan, jamaah.flatMap((j) => j.permintaan_kode ?? []))
    if (tolak) return tolak

    const { count: isi, error: isiErr } = await supabase
      .from('jamaah').select('id', { count: 'exact', head: true }).eq('id_hewan', id_hewan).is('deleted_at', null)
    if (isiErr) return dbErrorResponse(isiErr, 'Gagal membaca isi hewan')

    const { data: inserted, error } = await supabase
      .from('jamaah')
      .insert(barisJamaah(jamaah, hewan.paket_qurban as unknown as Paket, isi ?? 0, id_hewan, workspaceId, periodeId))
      .select('id')
    if (error) return dbErrorResponse(error, 'Gagal menambah jamaah')

    // Dibaca ulang: kode_jamaah diisi trigger setelah insert
    const { data: tersimpan, error: bacaErr } = await supabase
      .from('jamaah').select('*').in('id', inserted.map((j) => j.id)).order('created_at')
    if (bacaErr) return dbErrorResponse(bacaErr, 'Jamaah tersimpan, tetapi gagal dimuat ulang')

    const gagal = await aturPermintaan(access, tersimpan.map((j, i) => [j.id, jamaah[i]?.permintaan_kode]))
    if (gagal) return gagal
    return NextResponse.json({ hewan, jamaah: tersimpan })
  }

  // ── Mode A: buat hewan baru + jamaah ──
  const { id_paket, jamaah } = body
  const { data, error: paketErr } = await supabase
    .from('paket_qurban').select(KOLOM_PAKET).eq('id', id_paket).eq('id_workspace', workspaceId).maybeSingle()
  if (paketErr) return dbErrorResponse(paketErr, 'Gagal membaca paket')
  const paket = data as Paket | null
  if (!paket) return NextResponse.json({ error: 'Paket tidak ditemukan' }, { status: 404 })
  if (!paket.aktif) return NextResponse.json({ error: `Paket Tipe ${paket.kode_huruf} sedang dimatikan. Aktifkan dulu di Pengaturan.` }, { status: 409 })
  if (jamaah.length > paket.max_slot)
    return NextResponse.json({ error: 'Jumlah jamaah melebihi slot hewan (sapi 7, kambing 1)' }, { status: 400 })
  const tolak = await tolakKodePanitia(access, paket.jenis_hewan, jamaah.flatMap((j) => j.permintaan_kode ?? []))
  if (tolak) return tolak

  // Nomor aktif terkecil yang kosong, dipilih di dalam transaksi database supaya dua panitia tidak bertabrakan
  const { data: hewan, error: hewanError } = await supabase
    .rpc('buat_hewan_baru', { p_periode_id: periodeId, p_id_paket: id_paket })
  if (hewanError) return dbErrorResponse(hewanError, 'Gagal membuat data hewan')

  const { error: jamaahError } = await supabase
    .from('jamaah')
    .insert(barisJamaah(jamaah, paket, 0, hewan.id, workspaceId, periodeId))

  if (jamaahError) {
    // Hapus permanen hanya untuk Super Admin (RLS), jadi hewan yang batal dihapus biasa
    await supabase.from('hewan').update({ deleted_at: new Date().toISOString() }).eq('id', hewan.id)
    return dbErrorResponse(jamaahError, 'Gagal menyimpan data jamaah')
  }

  // Dibaca ulang: kode_jamaah diisi trigger setelah insert
  const { data: tersimpan, error: bacaErr } = await supabase
    .from('jamaah').select('*').eq('id_hewan', hewan.id).is('deleted_at', null).order('created_at')
  if (bacaErr) return dbErrorResponse(bacaErr, 'Data tersimpan, tetapi gagal dimuat ulang')

  const gagal = await aturPermintaan(access, tersimpan.map((j, i) => [j.id, jamaah[i]?.permintaan_kode]))
  if (gagal) return gagal

  return NextResponse.json({ hewan: { ...hewan, jamaah: [{ count: tersimpan.length }] }, jamaah: tersimpan })
}

// PATCH: edit data jamaah
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, editSchema)
  if (invalid) return invalid

  if (body.permintaan_kode) {
    const [{ data: lama, error: lamaErr }, { data: milik, error: milikErr }] = await Promise.all([
      access.supabase.from('jamaah').select('kode_jamaah').eq('id', body.id).eq('id_workspace', access.workspaceId).is('deleted_at', null).maybeSingle(),
      access.supabase.from('permintaan_bagian').select('kode_item').eq('id_jamaah', body.id).neq('status', 'DIBATALKAN'),
    ])
    if (lamaErr ?? milikErr) return dbErrorResponse((lamaErr ?? milikErr)!, 'Gagal membaca data jamaah')
    if (!lama) return tidakBisaDiubah()
    const tolak = await tolakKodePanitia(access, lama.kode_jamaah?.startsWith('KMB') ? 'KAMBING' : 'SAPI', body.permintaan_kode, milik!.map((m) => m.kode_item))
    if (tolak) return tolak
  }

  // Yang dikirim bisa hanya sebagian, jadi dicocokkan bersama nilai yang tersimpan
  const ubahBayar = body.nominal_tagihan !== undefined || body.nominal_terbayar !== undefined || body.status_bayar !== undefined
  let bayarLama = {}
  if (ubahBayar) {
    const { data: lama, error: lamaErr } = await access.supabase.from('jamaah').select('nominal_tagihan, nominal_terbayar, status_bayar')
      .eq('id', body.id).eq('id_workspace', access.workspaceId).is('deleted_at', null).maybeSingle()
    if (lamaErr) return dbErrorResponse(lamaErr, 'Gagal membaca pembayaran')
    if (!lama) return tidakBisaDiubah()
    const galat = galatBayar(body.status_bayar ?? lama.status_bayar, body.nominal_terbayar ?? lama.nominal_terbayar, body.nominal_tagihan ?? lama.nominal_tagihan)
    if (galat) return NextResponse.json({ error: galat }, { status: 400 })
    bayarLama = lama
  }

  const { data, error } = await access.supabase
    .from('jamaah')
    .update({
      ...isiJamaah(body),
      // diverifikasi_oleh dan diverifikasi_pada diisi trigger database
      nominal_tagihan: body.nominal_tagihan,
      nominal_terbayar: body.nominal_terbayar,
      status_bayar: body.status_bayar,
    })
    .eq('id', body.id)
    .eq('id_workspace', access.workspaceId)
    .match(bayarLama) // pembayaran yang berubah sejak dibaca di atas tidak ditimpa
    .is('deleted_at', null)
    .select()
    .maybeSingle()

  if (error) return dbErrorResponse(error, 'Gagal memperbarui data jamaah')
  if (!data && ubahBayar) return NextResponse.json({ error: 'Pembayaran baru saja diubah panitia lain, atau periodenya sudah diarsipkan. Muat ulang halaman ini.' }, { status: 409 })
  if (!data) return tidakBisaDiubah()
  const gagal = await aturPermintaan(access, [[data.id, body.permintaan_kode]], true)
  if (gagal) return gagal

  return NextResponse.json({ jamaah: data })
}

// PUT: pindah jamaah ke hewan lain
export async function PUT(request: NextRequest) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, pindahSchema)
  if (invalid) return invalid
  const { supabase, workspaceId } = access
  const { id_jamaah, id_hewan_baru } = body

  const { data: hewanTujuan, error: hewanErr } = await supabase
    .from('hewan')
    .select('id, periode_id, kode_resi')
    .eq('id', id_hewan_baru)
    .eq('id_workspace', workspaceId)
    .is('deleted_at', null)
    .maybeSingle()

  if (hewanErr) return dbErrorResponse(hewanErr, 'Gagal membaca hewan tujuan')
  if (!hewanTujuan)
    return NextResponse.json({ error: 'Hewan tujuan tidak ditemukan' }, { status: 404 })

  // Ditolak database (23514): slot penuh, beda kelompok hewan, atau hewan tujuan sudah masuk proses sembelih
  const { data: dipindah, error } = await supabase
    .from('jamaah')
    .update({ id_hewan: id_hewan_baru })
    .eq('id', id_jamaah)
    .eq('id_workspace', workspaceId)
    .eq('periode_id', hewanTujuan.periode_id)
    .is('deleted_at', null)
    .select('id')

  if (error) return dbErrorResponse(error, `Gagal memindahkan jamaah ke ${hewanTujuan.kode_resi}`)
  if (!dipindah.length) return tidakBisaDiubah()

  const { data, error: bacaErr } = await supabase.from('jamaah').select('*').eq('id', id_jamaah).single()
  if (bacaErr) return dbErrorResponse(bacaErr, 'Jamaah dipindah, tetapi gagal dimuat ulang')

  return NextResponse.json({ jamaah: data, kode_resi_baru: hewanTujuan.kode_resi })
}

// DELETE: hapus jamaah (soft delete)
export async function DELETE(request: NextRequest) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response

  const id = z.uuid().safeParse(request.nextUrl.searchParams.get('id'))
  if (!id.success) return NextResponse.json({ error: 'id wajib diisi' }, { status: 400 })

  // Biaya Sapi B yang dipegang nama ini pindah ke nama berikutnya di transaksi yang sama
  const { data, error } = await access.supabase.rpc('hapus_jamaah', { p_id: id.data })
  if (error) return dbErrorResponse(error, 'Jamaah tidak dihapus')
  if (!data) return tidakBisaDiubah()

  return NextResponse.json({ success: true, dipindah_ke: data.dipindah_ke })
}
