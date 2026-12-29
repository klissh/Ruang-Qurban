import type { JenisHewan, StatusHewan } from '@/types'

// Aturan kerja lapangan yang dipakai lebih dari satu halaman. Tanpa impor runtime supaya bisa diuji langsung:
// node --test lib/lapangan.test.mjs

export const FASE_SEMBELIH: { nama: string; status: StatusHewan[] }[] = [
  { nama: 'Pra-Sembelih',    status: ['TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH'] },
  { nama: 'Proses Olah',     status: ['SEDANG_DISEMBELIH', 'SUDAH_DISEMBELIH', 'PENCACAHAN', 'PACKING'] },
  { nama: 'Siap Distribusi', status: ['SELESAI'] },
]
const URUTAN = FASE_SEMBELIH.flatMap((f) => f.status)

/** Tahap setelah status ini, atau null bila sudah tahap terakhir. */
export const statusBerikutnya = (s: StatusHewan): StatusHewan | null => URUTAN[URUTAN.indexOf(s) + 1] ?? null

/** Hewan sudah dipotong: SUDAH_DISEMBELIH, PENCACAHAN, PACKING, atau SELESAI. */
export const sudahDisembelih = (s: StatusHewan) => URUTAN.indexOf(s) >= URUTAN.indexOf('SUDAH_DISEMBELIH')

/** Status baru berada sebelum status lama pada urutan tahap. */
export const statusMundur = (lama: StatusHewan, baru: StatusHewan) => URUTAN.indexOf(baru) < URUTAN.indexOf(lama)

/** Dibulatkan ke bawah supaya 100% hanya tampil bila benar-benar selesai semua. */
export const persen = (bagian: number, total: number) => (total > 0 ? Math.floor((bagian / total) * 100) : 0)

export type FilterJenis = 'SEMUA' | 'SAPI-A' | 'SAPI-B' | 'KAMBING'

export const cocokJenis = (h: { kode_resi: string; jenis_hewan: JenisHewan }, f: FilterJenis) =>
  f === 'SEMUA' || (f === 'KAMBING' ? h.jenis_hewan === 'KAMBING' : h.kode_resi.startsWith(f))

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
