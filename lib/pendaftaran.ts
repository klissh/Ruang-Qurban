import type { JenisPilihan, PengaturanDaftar } from '@/types'

// Aturan pendaftaran dan pembayaran yang dipakai server maupun browser.
// Diuji: node --test lib/pendaftaran.test.mjs

export const MAKS_BUKTI = 2 * 1024 * 1024
export const MIME_BUKTI = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const
export type MimeBukti = keyof typeof MIME_BUKTI

export const rupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`

/** Angka rupiah dari ketikan atau tempelan ("Rp 3.500.000,00" → 3500000), null bila kosong. */
export function bacaRupiah(teks: string): number | null {
  const angka = teks.replace(/,\d{2}$/, '').replace(/\D/g, '')
  return angka ? Number(angka) : null
}

/** Nama terbanyak dalam satu pendaftaran. Kambing: satu nama satu ekor. */
export const MAKS_NAMA: Record<JenisPilihan, number> = { SAPI_A: 7, SAPI_B: 7, KAMBING: 5 }

export const hargaPilihan = (p: PengaturanDaftar, jenis: JenisPilihan): number | null =>
  ({ SAPI_A: p.harga_sapi_a, SAPI_B: p.harga_sapi_b, KAMBING: p.harga_kambing })[jenis]
export const paketAktif = (p: PengaturanDaftar, jenis: JenisPilihan): boolean =>
  ({ SAPI_A: p.sapi_a_aktif, SAPI_B: p.sapi_b_aktif, KAMBING: p.kambing_aktif })[jenis]

/** Total satu pendaftaran; null bila harga belum diatur. Rumusnya sama dengan setujui_pendaftaran() di migrasi 014. */
export function totalTagihan(p: PengaturanDaftar, jenis: JenisPilihan, jumlah: number): number | null {
  const harga = hargaPilihan(p, jenis)
  // Penitipan sapi dihitung per ekor, bukan per nama
  return harga === null || jenis === 'SAPI_B' ? harga : harga * jumlah
}

/** Hitungan yang ditampilkan ke pendaftar, mis. "4 orang × Rp 3.500.000 = Rp 14.000.000". */
export function rincianTagihan(p: PengaturanDaftar, jenis: JenisPilihan, jumlah: number): string {
  const harga = hargaPilihan(p, jenis)
  const satuan = { SAPI_A: `${jumlah} orang`, SAPI_B: `1 ekor sapi titipan (${jumlah} nama)`, KAMBING: `${jumlah} ekor kambing` }[jenis]
  if (harga === null) return `${satuan} · biaya dikabari panitia`
  if (harga === 0) return `${satuan} · tanpa biaya`
  const total = rupiah(totalTagihan(p, jenis, jumlah) ?? 0)
  return jenis === 'SAPI_B' ? `${satuan} · Biaya pemotongan = ${total}` : `${satuan} × ${rupiah(harga)} = ${total}`
}

/** Label singkat untuk antrean panitia, mis. "Penitipan Sapi · 7 Nama". */
export const labelRombongan = (jenis: JenisPilihan, jumlah: number, titipKambing: boolean): string => ({
  SAPI_A: `Sapi Tipe A · ${jumlah} Orang`, SAPI_B: `Penitipan Sapi · ${jumlah} Nama`,
  KAMBING: `${titipKambing ? 'Penitipan Kambing' : 'Kambing Paket Masjid'} · ${jumlah} Ekor`,
})[jenis]

/** Isi kolom atas_nama lama: "Fulan (+3 lainnya)". */
export const ringkasNama = (nama: string[]): string => nama.length > 1 ? `${nama[0]} (+${nama.length - 1} lainnya)` : nama[0]

/** Nomor rekening di dalam teks bebas, supaya bisa disalin sekali ketuk. */
export const nomorRekening = (teks: string | null): string[] =>
  [...new Set((teks?.match(/\d[\d .-]{6,}\d/g) ?? []).map((n) => n.replace(/\D/g, '')).filter((n) => n.length >= 8))]

/** Jenis gambar dari isi berkas. Nama berkas dan MIME dari pengirim bisa dipalsukan, isinya tidak. */
export function jenisGambar(b: Uint8Array): MimeBukti | null {
  const cocok = (tanda: number[], dari = 0) => tanda.every((v, i) => b[dari + i] === v)
  if (cocok([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (cocok([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (cocok([0x52, 0x49, 0x46, 0x46]) && cocok([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}
