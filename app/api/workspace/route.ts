import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { type Access, dataOrThrow, dbErrorResponse, layananOffline, parseBody, requireApiAccess } from '@/lib/access'
import { KOLOM_PENGATURAN, rupiahSchema } from '@/lib/daftar'
import { LayananOfflineError } from '@/lib/errors'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { rapikanHp } from '@/lib/importParser'
import { MAKS_ITEM } from '@/lib/permintaan'
import { kodeTerpakai } from '@/lib/permintaanDb'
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
  /** Panitia sudah membaca peringatan bahwa ada hewan yang melebihi kuota baru */
  setuju_kuota_turun: z.boolean(),
}).partial().refine((b) => Object.keys(b).length > 0, 'Tidak ada yang diubah')

const tolak = (error: string, status: number, lain?: object) => NextResponse.json({ error, ...lain }, { status })

/**
 * Pilihan yang masih diminta tidak boleh hilang dari katalog, berpindah jenis, atau tidak lagi berlaku untuk hewan pemintanya.
 * Kuota boleh turun setelah dikonfirmasi: yang sudah terkonfirmasi tidak pernah dicabut.
 */
async function periksaKatalog(access: Access, lama: ItemPermintaan[], baru: ItemPermintaan[], setujuTurun: boolean) {
  const berubah = lama.map((l) => ({ lama: l, kini: baru.find((b) => b.kode === l.kode) }))
    .filter(({ lama, kini }) => kini?.punya_kuota !== lama.punya_kuota || kini.berlaku_untuk !== lama.berlaku_untuk)
  if (berubah.length) {
    const terpakai = await kodeTerpakai(access)
    for (const { lama: l, kini } of berubah) {
      const jenis = terpakai.get(l.kode)
      if (!jenis) continue
      if (!kini) return tolak(`"${l.label}" masih diminta jamaah, jadi tidak bisa dihapus. Matikan saja supaya tidak bisa dipilih lagi.`, 409)
      if (kini.punya_kuota !== l.punya_kuota) return tolak(`"${l.label}" sudah dipakai di pengajuan aktif, jadi jenisnya tidak bisa diubah.`, 400)
      if (kini.berlaku_untuk !== 'SEMUA' && [...jenis].some((j) => j !== kini.berlaku_untuk))
        return tolak(`"${l.label}" sudah diminta untuk ${kini.berlaku_untuk === 'SAPI' ? 'kambing' : 'sapi'} di pengajuan aktif, jadi harus tetap berlaku untuk hewan itu.`, 400)
    }
  }

  const turun = setujuTurun ? [] : baru.filter((b) => b.kuota_per_hewan !== null && b.kuota_per_hewan < (lama.find((l) => l.kode === b.kode)?.kuota_per_hewan ?? 0))
  for (const i of turun) {
    const bagian = dataOrThrow(await fetchAllRows((dari, sampai) => access.supabase.from('permintaan_bagian').select('id_hewan_sumber, periode_qurban!inner(status)')
      .eq('id_workspace', access.workspaceId).eq('periode_qurban.status', 'aktif').eq('kode_item', i.kode).in('status', ['TERKONFIRMASI', 'TERPENUHI_SURPLUS'])
      .order('id').range(dari, sampai))) ?? []
    const per = new Map<string, number>()
    for (const { id_hewan_sumber: h } of bagian) per.set(h, (per.get(h) ?? 0) + 1)
    const melebihi = [...per.values()].filter((n) => n > i.kuota_per_hewan!).length
    if (melebihi) return tolak(`${melebihi} hewan sudah punya ${i.label} terkonfirmasi lebih dari ${i.kuota_per_hewan}.`, 409, { kuota_turun: { label: i.label, kuota: i.kuota_per_hewan, hewan: melebihi } })
  }
  return null
}

/** Jumlah antrean yang naik setelah kuota ditambah; null bila gagal dihitung (kuotanya sendiri sudah tersimpan). */
async function naikkanCadangan({ supabase, workspaceId }: Access): Promise<number | null> {
  const { data: periode, error } = await supabase.from('periode_qurban').select('id').eq('id_workspace', workspaceId).eq('status', 'aktif').maybeSingle()
  if (!error && !periode) return 0
  const { data, error: rpcError } = error ? { data: null, error } : await supabase.rpc('promosikan_cadangan_kuota_naik', { p_workspace_id: workspaceId, p_periode_id: periode!.id })
  if (rpcError) console.error('[kuota]', rpcError.code, rpcError.message)
  return data
}

// PATCH: ganti nama masjid atau pengaturan pendaftaran online; hanya kolom yang dikirim. Slug tetap, jadi alamat dashboard tidak berubah.
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { setuju_kuota_turun, ...isi } = body

  let kuotaNaik = false
  if (isi.katalog_permintaan) {
    try {
      const { katalog_permintaan: lama } = dataOrThrow(await access.supabase.from('workspaces').select('katalog_permintaan').eq('id', access.workspaceId).single()) as { katalog_permintaan: ItemPermintaan[] }
      const ditolak = await periksaKatalog(access, lama, isi.katalog_permintaan, !!setuju_kuota_turun)
      if (ditolak) return ditolak
      kuotaNaik = isi.katalog_permintaan.some((b) => (b.kuota_per_hewan ?? 0) > (lama.find((l) => l.kode === b.kode)?.kuota_per_hewan ?? Infinity))
    } catch (e) {
      if (e instanceof LayananOfflineError) return layananOffline()
      throw e
    }
  }

  const { data, error } = await access.supabase
    .from('workspaces')
    .update(isi)
    .eq('id', access.workspaceId)
    .select(`nama, ${KOLOM_PENGATURAN}`)
  if (error) return dbErrorResponse(error, 'Gagal menyimpan pengaturan masjid')
  if (!data.length) return tolak('Anda tidak punya akses untuk tindakan ini', 403)
  return NextResponse.json({ success: true, ...data[0], ...(kuotaNaik && { cadangan_naik: await naikkanCadangan(access) }) })
}
