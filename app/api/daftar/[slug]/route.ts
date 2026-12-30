import { randomInt, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, layananOffline, pesanZod } from '@/lib/access'
import { BUCKET_BUKTI, bacaInfoDaftar, rupiahSchema } from '@/lib/daftar'
import { LayananOfflineError } from '@/lib/errors'
import { rapikanHp } from '@/lib/importParser'
import { jenisGambar, MAKS_BUKTI, MIME_BUKTI } from '@/lib/pendaftaran'
import { createServiceClient } from '@/lib/supabase/server'
import { JENIS_PILIHAN } from '@/types'

export const dynamic = 'force-dynamic'

type Konteks = { params: Promise<{ slug: string }> }
const tolak = (error: string, status: number) => NextResponse.json({ error }, { status })

const teksOpsional = (maks: number) => z.string().trim().max(maks, `Maksimal ${maks} karakter`).optional().transform((t) => t || null)
const schema = z.object({
  jenis_pilihan: z.enum(JENIS_PILIHAN, 'Pilih jenis hewan'),
  nama_lengkap: z.string().trim().min(3, 'Minimal 3 huruf').max(255),
  atas_nama: teksOpsional(255),
  no_hp: z.string().transform((teks, ctx) => {
    const { hp, masalah } = rapikanHp(teks)
    if (hp && !masalah) return hp
    ctx.addIssue({ code: 'custom', message: 'Nomor WhatsApp tidak valid, contoh: 081234567890' })
    return z.NEVER
  }),
  alamat_lengkap: teksOpsional(1000),
  metode_ambil: z.enum(['DIANTAR', 'AMBIL_SENDIRI', 'DISEDEKAHKAN']),
  catatan_khusus: teksOpsional(500),
  nominal_transfer: z.string().regex(/^\d{0,10}$/, 'Isi dengan angka').transform(Number).pipe(rupiahSchema),
}).refine((d) => d.metode_ambil !== 'DIANTAR' || d.alamat_lengkap, { path: ['alamat_lengkap'], message: 'Wajib diisi bila daging diantar' })

// Tanpa huruf dan angka yang mirip (0/O, 1/I/L)
const HURUF = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const acak = (n: number) => Array.from({ length: n }, () => HURUF[randomInt(HURUF.length)]).join('')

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
  if (!isian.success) return tolak(pesanZod(isian.error), 400)

  const berkas = form.get('bukti')
  const foto = berkas instanceof File && berkas.size > 0 ? berkas : null
  if (!foto && isian.data.nominal_transfer > 0) return tolak('Sertakan foto bukti transfer', 400)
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
  if (!hasil.info.pendaftaran_dibuka || !hasil.periodeId) return tolak('Pendaftaran online sedang ditutup', 403)

  const supabase = createServiceClient()
  let path: string | null = null
  if (isiFoto && mime) {
    path = `${hasil.workspaceId}/${hasil.periodeId}/${randomUUID()}.${MIME_BUKTI[mime]}`
    const { error } = await supabase.storage.from(BUCKET_BUKTI).upload(path, isiFoto, { contentType: mime })
    if (error) {
      console.error('[storage]', error.message)
      return tolak('Foto bukti belum bisa disimpan. Silakan coba beberapa saat lagi.', 503)
    }
  }

  const { data, error } = await supabase
    .from('pendaftaran_masuk')
    .insert({
      ...isian.data,
      id_workspace: hasil.workspaceId,
      periode_id: hasil.periodeId,
      kode_pendaftaran: `DFT-${acak(4)}-${acak(4)}`,
      bukti_bayar_path: path,
    })
    .select('kode_pendaftaran')
    .single()
  if (error) {
    // Foto tanpa pendaftaran hanya menghabiskan kuota Storage
    if (path) await supabase.storage.from(BUCKET_BUKTI).remove([path])
    return dbErrorResponse(error, 'Pendaftaran gagal disimpan')
  }
  return NextResponse.json({ kode_pendaftaran: data.kode_pendaftaran }, { status: 201 })
}
