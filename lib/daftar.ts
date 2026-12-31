import 'server-only'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { type Access, dataOrThrow, dbErrorResponse } from '@/lib/access'
import { rapikanHp } from '@/lib/importParser'
import { hpUntukTautan } from '@/lib/lapangan'
import { MAX_RUPIAH, PESAN_MAKS_RUPIAH } from '@/lib/pendaftaran'
import { createServiceClient } from '@/lib/supabase/server'
import { KOLOM_ATURAN_PERMINTAAN } from '@/lib/permintaanDb'
import type { InfoDaftar, ItemPermintaan, KontakPanitia, Paket } from '@/types'

/** Private bucket: tidak ada policy untuk anon maupun authenticated, hanya service_role di server. */
export const BUCKET_BUKTI = 'bukti-transfer'

export const rupiahSchema = z.number().int('Nominal harus rupiah utuh').min(0, 'Nominal tidak boleh negatif').max(MAX_RUPIAH, PESAN_MAKS_RUPIAH)

/** Nomor HP isian panitia, disimpan sebagai 08xxx. Kosong atau tanpa angka ("tidak ada") disimpan kosong; yang salah ketik ditolak. */
export const hpSchema = z.string().max(50, 'No. HP terlalu panjang').nullish().transform((v, ctx) => {
  const { hp, masalah } = rapikanHp(v ?? '')
  if (!hp || !masalah) return hp || null
  ctx.addIssue({ code: 'custom', message: 'No. HP tidak valid, contoh: 081234567890. Kosongkan bila tidak ada.' })
  return z.NEVER
})

/** Kolom workspaces untuk pengaturan pendaftaran (tipe PengaturanDaftar). */
export const KOLOM_PENGATURAN =
  `pendaftaran_dibuka, nama_bank, kode_bank, no_rekening, atas_nama_rekening, info_rekening, info_pelaksanaan, info_porsi, catatan_pendaftaran, cp_panitia, ${KOLOM_ATURAN_PERMINTAAN}` as const

/** Kolom paket_qurban untuk tipe Paket. */
export const KOLOM_PAKET = 'id, kode_huruf, pola_paket, jenis_hewan, model_harga, butuh_kedatangan, ikut_surplus, max_slot, nama, deskripsi, harga, porsi, aktif, is_default'

/** Semua paket satu masjid, urut tampil. */
export async function bacaPaket({ supabase, workspaceId }: Pick<Access, 'supabase' | 'workspaceId'>): Promise<Paket[]> {
  return dataOrThrow(await supabase
    .from('paket_qurban').select(KOLOM_PAKET).eq('id_workspace', workspaceId).order('urutan').order('kode_huruf')) as Paket[]
}

/** Nomor siap untuk wa.me; yang tidak valid tidak ditampilkan supaya tidak ada tautan putus. */
export const kontakTautan = (daftar: KontakPanitia[]): KontakPanitia[] => daftar.flatMap((k) => {
  const no_hp = hpUntukTautan(k.no_hp)
  return no_hp ? [{ ...k, no_hp }] : []
})

/** Info pendaftaran masjid untuk publik; null bila slug tidak ada. Id hanya untuk dipakai di server. */
export async function bacaInfoDaftar(slug: string): Promise<{ info: InfoDaftar; workspaceId: string; periodeId: string | null } | null> {
  // Service role: pengunjung tidak punya sesi dan anon tidak punya akses tabel apa pun
  const supabase = createServiceClient()
  const ws = dataOrThrow(await supabase
    .from('workspaces')
    .select(`id, nama, slug, ${KOLOM_PENGATURAN}`)
    .eq('slug', slug)
    .is('deleted_at', null)
    .maybeSingle())
  if (!ws) return null
  const [periodeRes, semuaPaket] = await Promise.all([
    supabase.from('periode_qurban').select('id, nama_event, tahun').eq('id_workspace', ws.id).eq('status', 'aktif').maybeSingle(),
    bacaPaket({ supabase, workspaceId: ws.id }),
  ])
  const periode = dataOrThrow(periodeRes)
  const { id, ...publik } = ws
  const cp_panitia = kontakTautan(publik.cp_panitia)
  const katalog_permintaan = (publik.katalog_permintaan as ItemPermintaan[]).filter((i) => i.aktif)
  // Info Porsi lama masih dipakai selama Jatah Daging paket sapinya kosong
  const paket = semuaPaket.filter((p) => p.aktif).map((p) => ({ ...p, porsi: p.porsi ?? (p.jenis_hewan === 'SAPI' ? publik.info_porsi : null) }))
  return {
    info: { ...publik, paket, cp_panitia, katalog_permintaan, periode_aktif: periode && { nama_event: periode.nama_event, tahun: periode.tahun } },
    workspaceId: id, periodeId: periode?.id ?? null,
  }
}

/** Antrean berisi data pribadi dan pembayaran, jadi mode lihat saja tidak cukup. Di demo isinya data contoh. */
export const bolehLihatPendaftaran = ({ permissions, workspace }: Access) => permissions.data_hewan === 'full' || workspace.is_demo

/** Kolom antrean yang ditampilkan di dashboard. */
export const KOLOM_PENDAFTARAN =
  'id, kode_pendaftaran, jenis_pilihan, id_paket, kode_paket_snapshot, nama_paket_snapshot, nama_lengkap, atas_nama, daftar_pengqurban, jumlah_slot, no_hp, alamat_lengkap, metode_ambil, catatan_khusus, sumber_hewan, nama_pengirim, no_hp_pengirim, sudah_transfer, nominal_transfer, harga_satuan_snapshot, total_tagihan_snapshot, bukti_bayar_path, status, alasan_tolak, diproses_nama, diproses_pada, created_at'

/** Jawaban saat tidak ada baris MENUNGGU yang terubah: milik masjid lain (404) atau sudah diproses (409). */
export async function gagalDiproses({ supabase, workspaceId }: Access, id: string) {
  const { data, error } = await supabase
    .from('pendaftaran_masuk').select('status, diproses_nama').eq('id', id).eq('id_workspace', workspaceId).maybeSingle()
  if (error) return dbErrorResponse(error, 'Gagal membaca pendaftaran')
  if (!data) return NextResponse.json({ error: 'Pendaftaran tidak ditemukan' }, { status: 404 })
  const pesan = data.status === 'MENUNGGU'
    ? 'Periode pendaftaran ini sudah diarsipkan'
    : `Pendaftaran ini sudah ${data.status === 'DISETUJUI' ? 'disetujui' : 'ditolak'} oleh ${data.diproses_nama ?? 'panitia lain'}`
  return NextResponse.json({ error: pesan }, { status: 409 })
}
