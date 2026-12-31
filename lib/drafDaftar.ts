import { MAKS_NAMA } from '@/lib/pendaftaran'
import { chipPublik, jenisHewan } from '@/lib/permintaan'
import type { InfoDaftar, JenisPilihan, MetodeAmbil, SumberHewan } from '@/types'

/** Isian /daftar yang belum terkirim. Hanya di tab browser ini (sessionStorage) dan tidak pernah memuat foto bukti atau persetujuan akad. */
export type Langkah = 'paket' | 'nama' | 'bagian' | 'bayar'
export interface Draf {
  kunci?: string // idempotency_key: kiriman ulang draf ini tidak menjadi pendaftaran kedua
  langkah: Langkah
  jenis: JenisPilihan | null
  orang: { nama: string; kode: string[] }[]
  minta: boolean | null
  pendaftar: string
  hp: string
  alamat: string
  sumber: SumberHewan | null
  pengirim: string
  hpPengirim: string
  metode: MetodeAmbil
  transfer: 'sudah' | 'nanti' | null
  nominalDiubah?: number | null
}

const kunciDraf = (slug: string) => `daftar-qurban:${slug}`

export function simpanDraf(slug: string, draf: Draf) {
  try { sessionStorage.setItem(kunciDraf(slug), JSON.stringify(draf)) } catch { /* penyimpanan dimatikan browser: formulir tetap jalan tanpa draf */ }
}
export function hapusDraf(slug: string) {
  try { sessionStorage.removeItem(kunciDraf(slug)) } catch { /* sama */ }
}

/** Dicocokkan lagi dengan pengaturan masjid sekarang: paket atau pilihan yang sudah dimatikan panitia tidak ikut dipulihkan. */
export function bacaDraf(info: InfoDaftar, paket: JenisPilihan[]): Draf | null {
  try {
    const d: Draf | null = JSON.parse(sessionStorage.getItem(kunciDraf(info.slug)) ?? 'null')
    if (!d || !Array.isArray(d.orang) || !d.orang.length) return null
    if (!d.jenis || !paket.includes(d.jenis)) return { ...d, jenis: paket.length === 1 ? paket[0] : null, langkah: 'paket', minta: null, orang: d.orang.map((o) => ({ ...o, kode: [] })) }
    const chip = chipPublik(info, jenisHewan(d.jenis)).map((c) => c.kode)
    return {
      ...d,
      orang: d.orang.slice(0, MAKS_NAMA[d.jenis]).map((o) => ({ ...o, kode: o.kode.filter((k) => chip.includes(k)) })),
      langkah: d.langkah === 'bagian' && !(d.minta && chip.length) ? 'nama' : d.langkah,
    }
  } catch {
    return null // rusak atau tidak bisa dibaca
  }
}
