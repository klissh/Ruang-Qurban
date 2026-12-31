import type { JenisHewan, Paket, PolaPaket } from '@/types'

// Paket qurban: empat pola baku, hurufnya A sampai Z. Dipakai server maupun browser.
// Diuji: node --test lib/pendaftaran.test.mjs

export const MAKS_PAKET = 12

/** Pilihan pola saat membuat paket baru, dengan bahasa panitia. */
export const POLA_PAKET: Record<PolaPaket, { jenis: JenisHewan; label: string; isi: string; harga: string }> = {
  SAPI_MASJID:    { jenis: 'SAPI',    label: 'Sapi Patungan Masjid',  isi: 'Masjid menyediakan sapi, 1 sapi untuk 7 orang. Harga per orang.', harga: 'Harga per orang (1/7 sapi)' },
  SAPI_TITIP:     { jenis: 'SAPI',    label: 'Sapi Penitipan',        isi: 'Jamaah membawa sapi sendiri, 1 sampai 7 nama. Biaya per ekor.',   harga: 'Biaya pemotongan per ekor' },
  KAMBING_MASJID: { jenis: 'KAMBING', label: 'Kambing Paket Masjid',  isi: 'Masjid menyediakan kambing, 1 ekor untuk 1 nama.',                harga: 'Harga per ekor' },
  KAMBING_TITIP:  { jenis: 'KAMBING', label: 'Kambing Penitipan',     isi: 'Jamaah membawa kambing sendiri, 1 ekor untuk 1 nama.',           harga: 'Biaya pemotongan per ekor' },
}

/** Label pendek untuk filter dan lencana: "Sapi A", "Kambing C". */
export const labelPaket = (p: Pick<Paket, 'jenis_hewan' | 'kode_huruf'>) => `${p.jenis_hewan === 'SAPI' ? 'Sapi' : 'Kambing'} ${p.kode_huruf}`

/** Label lengkap: "Tipe A — Sapi Paket Masjid". */
export const namaPaket = (p: Pick<Paket, 'kode_huruf' | 'nama'>) => `Tipe ${p.kode_huruf} — ${p.nama}`

/** Paket yang ditawarkan sekarang, ditambah yang sudah punya hewan di daftar ini. */
export function paketTampil(paket: Paket[], hewan: { id_paket: string }[]): Paket[] {
  const dipakai = new Set(hewan.map((h) => h.id_paket))
  return paket.filter((p) => p.aktif || dipakai.has(p.id))
}

/** Huruf yang belum dipakai paket mana pun di masjid ini. */
export const hurufKosong = (paket: Pick<Paket, 'kode_huruf'>[]): string[] =>
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((h) => !paket.some((p) => p.kode_huruf === h))
