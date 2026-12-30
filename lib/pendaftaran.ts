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

export const hargaPilihan = (p: PengaturanDaftar, jenis: JenisPilihan): number | null =>
  ({ SAPI_A: p.harga_sapi_a, SAPI_B: p.harga_sapi_b, KAMBING: p.harga_kambing })[jenis]

/** Awalan kode_resi untuk pilihan ini; sama dengan setujui_pendaftaran() di migrasi 012. */
export const AWALAN_RESI: Record<JenisPilihan, string> = { SAPI_A: 'SAPI-A', SAPI_B: 'SAPI-B', KAMBING: 'KMB-' }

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
