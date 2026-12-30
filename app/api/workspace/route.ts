import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { type Access, dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { KOLOM_PENGATURAN, rupiahSchema } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { rapikanHp } from '@/lib/importParser'
import { MAKS_ITEM } from '@/lib/permintaan'
import type { ItemPermintaan } from '@/types'

const teks = (maks: number) => z.string().trim().max(maks, `Maksimal ${maks.toLocaleString('id-ID')} karakter`).transform((t) => t || null)
const kontak = z.object({
  nama: z.string().trim().min(1, 'Isi nama kontak panitia').max(100),
  no_hp: z.string().transform((t, ctx) => {
    const { hp, masalah } = rapikanHp(t)
    if (hp && !masalah) return hp
    ctx.addIssue({ code: 'custom', message: 'Nomor WhatsApp kontak panitia tidak valid, contoh: 081234567890' })
    return z.NEVER
  }),
  peran: z.string().trim().max(50).optional().transform((t) => t || undefined),
})

const itemKatalog = z.strictObject({
  kode: z.string().regex(/^[a-z0-9_]{1,50}$/, 'Kode pilihan tidak valid'),
  label: z.string().trim().min(1, 'Isi nama pilihan').max(100, 'Nama pilihan maksimal 100 karakter'),
  aktif: z.boolean(),
  punya_kuota: z.boolean(),
  kuota_per_hewan: z.number('Isi kuota 1 sampai 20').int('Kuota harus bilangan bulat').min(1, 'Isi kuota 1 sampai 20').max(20, 'Isi kuota 1 sampai 20').nullable(),
  berlaku_untuk: z.enum(['SEMUA', 'SAPI', 'KAMBING']),
}).refine((i) => !i.punya_kuota || i.kuota_per_hewan !== null, { path: ['kuota_per_hewan'], message: 'Isi kuota 1 sampai 20' })
  .transform((i) => i.punya_kuota ? i : { ...i, kuota_per_hewan: null })
const maksPermintaan = (maks: number) => z.number().int().min(0).max(maks, `Batas permintaan maksimal ${maks}, atau pilih Bebas`).nullable()

const schema = z.object({
  nama: z.string().trim().min(3, 'Minimal 3 huruf').max(255),
  pendaftaran_dibuka: z.boolean(),
  sapi_a_aktif: z.boolean(),
  sapi_b_aktif: z.boolean(),
  kambing_aktif: z.boolean(),
  kambing_is_penitipan: z.boolean(),
  harga_sapi_a: rupiahSchema.nullable(),
  harga_sapi_b: rupiahSchema.nullable(),
  harga_kambing: rupiahSchema.nullable(),
  nama_bank: teks(100),
  kode_bank: teks(20),
  no_rekening: teks(50).refine((t) => !t || /^\d[\d .-]*$/.test(t), 'Nomor rekening hanya berisi angka'),
  atas_nama_rekening: teks(150),
  info_rekening: teks(1000),
  info_pelaksanaan: teks(2000),
  info_porsi: teks(2000),
  porsi_sapi: teks(200),
  porsi_kambing: teks(200),
  catatan_pendaftaran: teks(2000),
  cp_panitia: z.array(kontak).max(3, 'Maksimal 3 kontak panitia'),
  permintaan_aktif: z.boolean(),
  maks_permintaan_sapi: maksPermintaan(3),
  maks_permintaan_kambing: maksPermintaan(2),
  katalog_permintaan: z.array(itemKatalog).max(MAKS_ITEM, `Maksimal ${MAKS_ITEM} pilihan`)
    .refine((k) => new Set(k.map((i) => i.kode)).size === k.length, 'Ada pilihan dengan nama yang sama'),
}).partial().refine((b) => Object.keys(b).length > 0, 'Tidak ada yang diubah')

/** Pilihan yang masih diminta tidak boleh hilang dari katalog: kuotanya tidak terhitung dan pendaftarannya tidak bisa disetujui. */
async function tolakBilaDipakai({ supabase, workspaceId }: Access, baru: ItemPermintaan[]) {
  const { data: ws, error } = await supabase.from('workspaces').select('katalog_permintaan').eq('id', workspaceId).single()
  if (error) return dbErrorResponse(error, 'Gagal membaca katalog')
  const hilang = (ws.katalog_permintaan as ItemPermintaan[]).filter((i) => !baru.some((b) => b.kode === i.kode))
  if (hilang.length === 0) return null
  const kode = hilang.map((i) => i.kode)

  const { data: periode, error: periodeError } = await supabase
    .from('periode_qurban').select('id').eq('id_workspace', workspaceId).eq('status', 'aktif').maybeSingle()
  if (periodeError) return dbErrorResponse(periodeError, 'Gagal membaca periode')
  if (!periode) return null
  const [dipakai, antre] = await Promise.all([
    supabase.from('permintaan_bagian').select('kode_item')
      .eq('id_workspace', workspaceId).eq('periode_id', periode.id).neq('status', 'DIBATALKAN').in('kode_item', kode).limit(1),
    fetchAllRows((dari, sampai) => supabase.from('pendaftaran_masuk').select('daftar_pengqurban')
      .eq('id_workspace', workspaceId).eq('periode_id', periode.id).eq('status', 'MENUNGGU').order('id').range(dari, sampai)),
  ])
  const bacaError = dipakai.error ?? antre.error
  if (bacaError) return dbErrorResponse(bacaError, 'Gagal memeriksa permintaan')
  const terpakai = dipakai.data?.[0]?.kode_item ?? (antre.data ?? [])
    .flatMap((d) => (d.daftar_pengqurban as { permintaan_kode?: string[] }[]).flatMap((p) => p.permintaan_kode ?? [])).find((k) => kode.includes(k))
  const item = hilang.find((i) => i.kode === terpakai)
  return item ? NextResponse.json({ error: `"${item.label}" masih diminta jamaah, jadi tidak bisa dihapus. Matikan saja supaya tidak bisa dipilih lagi.` }, { status: 409 }) : null
}

// PATCH: ganti nama masjid atau pengaturan pendaftaran online; hanya kolom yang dikirim. Slug tetap, jadi alamat dashboard tidak berubah.
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  if (body.katalog_permintaan) {
    const tolak = await tolakBilaDipakai(access, body.katalog_permintaan)
    if (tolak) return tolak
  }

  const { data, error } = await access.supabase
    .from('workspaces')
    .update(body)
    .eq('id', access.workspaceId)
    .select(`nama, ${KOLOM_PENGATURAN}`)
  if (error) return dbErrorResponse(error, 'Gagal menyimpan pengaturan masjid')
  if (!data.length) return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })
  return NextResponse.json({ success: true, ...data[0] })
}
