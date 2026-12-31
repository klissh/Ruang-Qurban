import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, layananOffline, pesanZod } from '@/lib/access'
import { BUCKET_BUKTI, bacaInfoDaftar, rupiahSchema } from '@/lib/daftar'
import { LayananOfflineError } from '@/lib/errors'
import { rapikanHp } from '@/lib/importParser'
import { galatTransfer, hargaPilihan, jenisGambar, MAKS_BUKTI, MAKS_NAMA, MIME_BUKTI, paketAktif, ringkasNama, totalTagihan } from '@/lib/pendaftaran'
import { jenisHewan, MAKS_ITEM, periksaPermintaan } from '@/lib/permintaan'
import { createServiceClient } from '@/lib/supabase/server'
import { kodeLacakUnik } from '@/lib/tracking-code'
import { JENIS_PILIHAN } from '@/types'

export const dynamic = 'force-dynamic'

const PESAN_KAMBING = 'Pendaftaran kambing hanya untuk 1 nama pengqurban (1 ekor per formulir).'
type Konteks = { params: Promise<{ slug: string }> }
const tolak = (error: string, status: number) => NextResponse.json({ error }, { status })

const teksOpsional = (maks: number) => z.string().trim().max(maks, `Maksimal ${maks} karakter`).optional().transform((t) => t || null)
const hp = (contoh: string) => (teks: string, ctx: z.RefinementCtx) => {
  const { hp, masalah } = rapikanHp(teks)
  if (hp && !masalah) return hp
  ctx.addIssue({ code: 'custom', message: `${contoh} tidak valid, contoh: 081234567890` })
  return z.NEVER
}
// Formulir multipart hanya mengenal teks: daftar nama dikirim sebagai JSON
const daftarNama = z.string().max(8000).transform((teks, ctx): unknown => {
  try { return JSON.parse(teks) } catch {
    ctx.addIssue({ code: 'custom', message: 'Daftar nama tidak terbaca' })
    return z.NEVER
  }
}).pipe(z.array(z.preprocess((v) => typeof v === 'string' ? { atas_nama: v } : v, z.strictObject({
  atas_nama: z.string('Nama pengqurban wajib diisi').trim().min(1, 'Nama pengqurban wajib diisi').max(150, 'Nama pengqurban maksimal 150 karakter'),
  permintaan_kode: z.array(z.string().max(50)).max(MAKS_ITEM).default([]),
}))).min(1, 'Isi minimal satu nama pengqurban'))
// Permintaan hanya lewat chip; tulisan bebas ditolak, bukan dibuang diam-diam
const tanpaTeks = z.string().trim().max(0, 'Permintaan khusus hanya bisa dipilih dari pilihan panitia').optional().transform(() => undefined)

const schema = z.object({
  jenis_pilihan: z.enum(JENIS_PILIHAN, 'Pilih jenis hewan'),
  nama_lengkap: z.string().trim().min(3, 'Minimal 3 huruf').max(255),
  daftar_pengqurban: daftarNama,
  no_hp: z.string().transform(hp('Nomor WhatsApp')),
  alamat_lengkap: teksOpsional(1000),
  metode_ambil: z.enum(['DIANTAR', 'AMBIL_SENDIRI', 'DISEDEKAHKAN']),
  catatan_khusus: tanpaTeks,
  catatan_bebas: tanpaTeks,
  sumber_hewan: z.enum(['PEDAGANG', 'BAWA_SENDIRI']).or(z.literal('')).optional().transform((v) => v || null),
  nama_pengirim: teksOpsional(255),
  no_hp_pengirim: z.string().trim().optional().transform((t, ctx) => t ? hp('Nomor HP pengirim')(t, ctx) : null),
  sudah_transfer: z.enum(['true', 'false']).transform((v) => v === 'true'),
  nominal_transfer: z.string().regex(/^\d{0,20}$/, 'Isi dengan angka').default('').transform(Number).pipe(rupiahSchema),
  idempotency_key: z.uuidv4('Kunci formulir tidak valid').optional(),
  akad_disetujui: z.literal('true', 'Centang akad lebih dulu').transform(() => true),
})
  .refine((d) => d.metode_ambil !== 'DIANTAR' || (d.alamat_lengkap?.length ?? 0) >= 5, { path: ['alamat_lengkap'], message: 'Alamat minimal 5 karakter bila daging diantar' })
  .refine((d) => d.daftar_pengqurban.length <= MAKS_NAMA[d.jenis_pilihan], {
    path: ['daftar_pengqurban'], error: (i) => (i.input as { jenis_pilihan: string }).jenis_pilihan === 'KAMBING' ? PESAN_KAMBING : 'Maksimal 7 nama untuk pilihan ini',
  })

const KOLOM_TERIMA = 'kode_pendaftaran, total_tagihan_snapshot, jumlah_slot, jenis_pilihan, daftar_pengqurban, sudah_transfer'
/** Isi Tanda Terima, selalu dari baris yang tersimpan supaya kiriman ulang menjawab sama persis. */
const tandaTerima = (d: { kode_pendaftaran: string; total_tagihan_snapshot: number | null; jumlah_slot: number; jenis_pilihan: string; daftar_pengqurban: { atas_nama: string }[]; sudah_transfer: boolean }) =>
  NextResponse.json({
    kode_pendaftaran: d.kode_pendaftaran,
    total_tagihan: d.total_tagihan_snapshot, // null = harga belum diatur
    jumlah_slot: d.jumlah_slot,
    jenis_pilihan: d.jenis_pilihan,
    daftar_pengqurban: d.daftar_pengqurban.map((o) => o.atas_nama),
    sudah_transfer: d.sudah_transfer,
  }, { status: 201 })

// GET: info pendaftaran satu masjid untuk halaman publik
export async function GET(_request: NextRequest, { params }: Konteks) {
  try {
    const hasil = await bacaInfoDaftar((await params).slug)
    return hasil ? NextResponse.json({ data: hasil.info }) : tolak('Masjid tidak ditemukan', 404)
  } catch (e) {
    // DB mati tidak boleh tampil sebagai "masjid tidak ditemukan"
    if (e instanceof LayananOfflineError) return layananOffline()
    throw e
  }
}

// POST: formulir pendaftaran publik. Berhenti di pendaftaran_masuk sampai disetujui panitia.
export async function POST(request: NextRequest, { params }: Konteks) {
  // Ditolak sebelum isinya dibaca ke memori. Lebihnya untuk isian teks dan pembatas multipart.
  if (Number(request.headers.get('content-length')) > MAKS_BUKTI + 100_000) return tolak('Foto bukti transfer maksimal 2 MB', 413)
  const form = await request.formData().catch(() => null)
  if (!form) return tolak('Formulir tidak terbaca', 400)
  // Kolom jebakan: tersembunyi dari manusia, biasanya ikut diisi bot
  if (form.get('situs_web')) return tolak('Formulir tidak dapat diproses', 400)

  const isian = schema.safeParse(Object.fromEntries([...form].filter(([, v]) => typeof v === 'string')))
  if (!isian.success) return tolak(isian.error.issues[0].message === PESAN_KAMBING ? PESAN_KAMBING : pesanZod(isian.error), 400)

  const { daftar_pengqurban: orang, sudah_transfer, ...data } = isian.data
  const nama = orang.map((o) => o.atas_nama)
  const berkas = form.get('bukti')
  const foto = sudah_transfer && berkas instanceof File && berkas.size > 0 ? berkas : null
  if (sudah_transfer && (!foto || !data.nominal_transfer)) return tolak('Isi nominal dan sertakan foto bukti transfer, atau pilih transfer nanti', 400)
  let isiFoto: Uint8Array | null = null
  let mime: ReturnType<typeof jenisGambar> = null
  if (foto) {
    if (foto.size > MAKS_BUKTI) return tolak('Foto bukti transfer maksimal 2 MB', 413)
    isiFoto = new Uint8Array(await foto.arrayBuffer())
    mime = foto.type in MIME_BUKTI ? jenisGambar(isiFoto) : null
    if (!mime) return tolak('Bukti transfer harus berupa foto JPG, PNG, atau WebP', 400)
  }

  let hasil: Awaited<ReturnType<typeof bacaInfoDaftar>>
  try {
    hasil = await bacaInfoDaftar((await params).slug)
  } catch (e) {
    if (e instanceof LayananOfflineError) return layananOffline()
    throw e
  }
  if (!hasil) return tolak('Masjid tidak ditemukan', 404)
  const { workspaceId } = hasil
  const supabase = createServiceClient()
  // Formulir yang sama dikirim lagi (sinyal putus, tombol ditekan dua kali): jawab dengan pendaftaran yang sudah ada
  const pernah = () => supabase.from('pendaftaran_masuk').select(KOLOM_TERIMA).eq('id_workspace', workspaceId).eq('idempotency_key', data.idempotency_key!).maybeSingle()
  if (data.idempotency_key) {
    const { data: ada, error } = await pernah()
    if (error) return dbErrorResponse(error, 'Pendaftaran gagal disimpan')
    if (ada) return tandaTerima(ada)
  }
  if (!hasil.info.pendaftaran_dibuka || !hasil.periodeId) return tolak('Pendaftaran online sedang ditutup', 403)
  if (!paketAktif(hasil.info, data.jenis_pilihan)) return tolak('Pilihan hewan ini sedang tidak dibuka panitia', 400)
  const total = totalTagihan(hasil.info, data.jenis_pilihan, nama.length) // null = harga belum diatur
  const galat = sudah_transfer && (total === 0 ? 'Paket ini tanpa biaya, jadi tidak perlu transfer' : galatTransfer(data.nominal_transfer, total))
  if (galat) return tolak(galat, 400)
  for (const o of orang) {
    const salah = periksaPermintaan(hasil.info, jenisHewan(data.jenis_pilihan), o.permintaan_kode)
    if (salah) return tolak(`${o.atas_nama}: ${salah}`, 400)
  }
  const titipan = data.jenis_pilihan === 'SAPI_B' || (data.jenis_pilihan === 'KAMBING' && hasil.info.kambing_is_penitipan)

  const kode = await kodeLacakUnik(supabase)
  if (!kode) return layananOffline()
  let path: string | null = null
  if (isiFoto && mime) {
    path = `${hasil.workspaceId}/${hasil.periodeId}/${randomUUID()}.${MIME_BUKTI[mime]}`
    const { error } = await supabase.storage.from(BUCKET_BUKTI).upload(path, isiFoto, { contentType: mime })
    if (error) {
      console.error('[storage]', error.message)
      return tolak('Foto bukti belum bisa disimpan. Silakan coba beberapa saat lagi.', 503)
    }
  }

  const { data: baris, error } = await supabase
    .from('pendaftaran_masuk')
    .insert({
      ...data,
      ...(!titipan && { sumber_hewan: null, nama_pengirim: null, no_hp_pengirim: null }),
      atas_nama: ringkasNama(nama),
      daftar_pengqurban: orang,
      jumlah_slot: nama.length,
      sudah_transfer,
      nominal_transfer: sudah_transfer ? data.nominal_transfer : 0,
      id_workspace: hasil.workspaceId,
      periode_id: hasil.periodeId,
      kode_pendaftaran: kode,
      harga_satuan_snapshot: hargaPilihan(hasil.info, data.jenis_pilihan),
      total_tagihan_snapshot: total,
      bukti_bayar_path: path,
    })
    .select(KOLOM_TERIMA)
    .single()
  if (error) {
    // Foto tanpa pendaftaran hanya menghabiskan kuota Storage
    if (path) await supabase.storage.from(BUCKET_BUKTI).remove([path])
    // Dua kiriman bersamaan: yang kalah cepat menjawab dengan baris milik yang menang
    if (error.code === '23505' && data.idempotency_key) {
      const { data: ada } = await pernah()
      if (ada) return tandaTerima(ada)
    }
    return dbErrorResponse(error, 'Pendaftaran gagal disimpan')
  }
  return tandaTerima(baris)
}
