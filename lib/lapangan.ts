import type { JenisHewan, MetodeAmbil, StatusHewan, StatusPenerimaan } from '@/types'

// Aturan kerja lapangan yang dipakai lebih dari satu halaman. Tanpa impor runtime supaya bisa diuji langsung:
// node --test lib/lapangan.test.mjs

export const FASE_SEMBELIH: { nama: string; status: StatusHewan[] }[] = [
  { nama: 'Pra-Sembelih',      status: ['TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH'] },
  { nama: 'Penyembelihan',     status: ['DIPANGGIL', 'SEDANG_DISEMBELIH', 'SUDAH_DISEMBELIH'] },
  { nama: 'Pengulitan & Olah', status: ['PENGULITAN', 'PENCACAHAN', 'PACKING'] },
  { nama: 'Siap Distribusi',   status: ['SELESAI'] },
]
const URUTAN = FASE_SEMBELIH.flatMap((f) => f.status)

/** Tahap setelah status ini, atau null bila sudah tahap terakhir. */
export const statusBerikutnya = (s: StatusHewan): StatusHewan | null => URUTAN[URUTAN.indexOf(s) + 1] ?? null

/** Hewan sudah dipotong: SUDAH_DISEMBELIH sampai SELESAI. */
export const sudahDisembelih = (s: StatusHewan) => URUTAN.indexOf(s) >= URUTAN.indexOf('SUDAH_DISEMBELIH')

/** Status baru berada sebelum status lama pada urutan tahap. */
export const statusMundur = (lama: StatusHewan, baru: StatusHewan) => URUTAN.indexOf(baru) < URUTAN.indexOf(lama)

/** Jamaah hanya boleh masuk ke hewan sebelum tahap Dipanggil. Sama dengan jaga_jamaah_masuk_hewan() di migrasi 019. */
export const bisaTerimaJamaah = (s: StatusHewan) => FASE_SEMBELIH[0].status.includes(s)

/** Dibulatkan ke bawah supaya 100% hanya tampil bila benar-benar selesai semua. */
export const persen = (bagian: number, total: number) => (total > 0 ? Math.floor((bagian / total) * 100) : 0)

export type FilterJenis = 'SEMUA' | 'SAPI-A' | 'SAPI-B' | 'KAMBING'

export const cocokJenis = (h: { kode_resi: string; jenis_hewan: JenisHewan }, f: FilterJenis) =>
  f === 'SEMUA' || (f === 'KAMBING' ? h.jenis_hewan === 'KAMBING' : h.kode_resi.startsWith(f))

/** Jamaah hanya bisa dipindah di dalam kelompok yang sama, karena tagihannya berbeda. */
export const kelompokHewan = (h: { kode_resi: string; jenis_hewan: JenisHewan }) =>
  h.jenis_hewan === 'KAMBING' ? 'KAMBING' : h.kode_resi.startsWith('SAPI-B') ? 'SAPI-B' : 'SAPI-A'

/** Satu-satunya isi keterangan_gagal: tampil di tracking publik, jadi tulisan bebas tidak diterima. */
export const ALASAN_GAGAL = [
  'Tidak ada orang / ditelpon tidak diangkat',
  'Alamat belum ketemu',
  'Kendala Kendaraan Kurir',
  'Kondisi Cuaca Buruk',
] as const
export const alasanBaku = (t: string | null) => ALASAN_GAGAL.find((a) => a === t) ?? null

export type FilterPenerimaan = 'SEMUA' | 'BELUM_TIBA' | 'PERLU_KONFIRMASI' | 'SALAH_ALAMAT' | 'TANPA_NAMETAG'
interface DataPenerimaan { status: StatusHewan; status_penerimaan: StatusPenerimaan; nametag_terpasang: boolean }

/** Check-in hanya untuk hewan yang belum masuk antrean sembelih. */
export const bisaCheckIn = (s: StatusHewan) => s === 'TERDAFTAR' || s === 'SAMPAI_MASJID'

export function cocokPenerimaan(h: DataPenerimaan, f: FilterPenerimaan): boolean {
  if (f === 'SEMUA') return true
  if (f === 'TANPA_NAMETAG') return bisaCheckIn(h.status) && h.status_penerimaan === 'TERVERIFIKASI' && !h.nametag_terpasang
  // Hewan lama yang sudah lewat tahap ini tidak pernah di-check-in, jadi tidak ditagih
  return h.status_penerimaan === f && (f !== 'BELUM_TIBA' || bisaCheckIn(h.status))
}

/** Nomor yang tercetak di label ("SAPI-A01-3" → 3), bukan urutan di layar: nomor bisa berlubang setelah ada yang dihapus. */
export const nomorJamaah = (j: { kode_jamaah: string | null }, indeks: number): number =>
  Number(j.kode_jamaah?.match(/^SAPI-.+-(\d+)$/)?.[1] ?? indeks + 1)

/** Kantong yang sudah berlabel. Yang disedekahkan tidak butuh label nama, jadi tidak dihitung. */
export function hitungKantong(jamaah: { metode_ambil: MetodeAmbil; sudah_dipacking: boolean }[]): { terlabel: number; total: number } {
  const perlu = jamaah.filter((j) => j.metode_ambil !== 'DISEDEKAHKAN')
  return { terlabel: perlu.filter((j) => j.sudah_dipacking).length, total: perlu.length }
}

/** Nomor HP Indonesia dalam bentuk 62xxx, dari tulisan apa pun (0812-…, +62 812…, 812…). */
export function normalisasiHp(noHp: string): string {
  const angka = noHp.replace(/\D/g, '').replace(/^00/, '')
  if (angka.startsWith('0')) return '62' + angka.slice(1)
  if (angka.startsWith('62')) return '62' + angka.slice(2).replace(/^0/, '')
  return '62' + angka
}

/** Nomor siap pakai untuk tautan tel: dan wa.me, atau null bila kosong atau terlalu pendek. */
export function hpUntukTautan(noHp: string | null): string | null {
  const hp = normalisasiHp(noHp ?? '')
  return hp.length >= 10 ? hp : null
}

export const tautanWa = (hp: string, pesan?: string) => `https://wa.me/${hp}${pesan ? `?text=${encodeURIComponent(pesan)}` : ''}`

interface DataCari {
  nama_lengkap: string
  kode_jamaah: string | null
  no_hp: string | null
  alamat_lengkap: string | null
}

export function cocokPengantaran(j: DataCari, kodeResi: string | undefined, cari: string): boolean {
  const q = cari.trim().toLowerCase()
  if (!q) return true
  if ([j.nama_lengkap, j.kode_jamaah, j.no_hp, j.alamat_lengkap, kodeResi].some((t) => t?.toLowerCase().includes(q))) return true
  // Nomor dicocokkan tanpa spasi, strip, dan awalan 0/62
  if (!j.no_hp || !/^[\d\s+().-]+$/.test(q)) return false
  const inti = q.replace(/\D/g, '').replace(/^(62|0)/, '')
  return inti.length >= 3 && normalisasiHp(j.no_hp).includes(inti)
}
