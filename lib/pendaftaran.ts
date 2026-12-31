import type { JenisPilihan, PendaftaranMasuk, PengaturanDaftar, StatusBayar } from '@/types'

// Aturan pendaftaran dan pembayaran yang dipakai server maupun browser.
// Diuji: node --test lib/pendaftaran.test.mjs

export const MAKS_BUKTI = 2 * 1024 * 1024
export const MIME_BUKTI = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const
export type MimeBukti = keyof typeof MIME_BUKTI

export const rupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`

/** Batas keras semua nominal: 9 digit, jauh di bawah batas INTEGER database. */
export const MAX_RUPIAH = 999_999_999
export const PESAN_MAKS_RUPIAH = `Maksimal ${rupiah(MAX_RUPIAH)} (9 digit).`

/**
 * Angka rupiah dari ketikan atau tempelan ("Rp 3.500.000,00" → 3500000), null bila kosong.
 * Berhenti di 10 digit: satu digit di atas batas, supaya angka kebesaran terbaca salah dan bukan diam-diam terpotong menjadi sah.
 */
export function bacaRupiah(teks: string): number | null {
  const angka = teks.replace(/,\d{2}$/, '').replace(/\D/g, '')
  return angka ? Number(angka.replace(/^0+(?=\d)/, '').slice(0, 10)) : null
}

/**
 * Pesan bila nominal tidak cocok dengan status bayar, atau null bila sah. `total` null = harga belum diatur.
 * `nama` = jumlah orang yang menanggung bersama; sisa pembagiannya dibebankan ke nama pertama oleh setujui_pendaftaran().
 */
export function galatBayar(status: StatusBayar, nominal: number | null, total: number | null, nama = 1): string | null {
  const n = nominal ?? 0
  if (n > MAX_RUPIAH) return PESAN_MAKS_RUPIAH
  if (status === 'BELUM_BAYAR') return n > 0 ? 'Status Belum Bayar tidak boleh disertai nominal.' : null
  if (total === 0) return n > 0 ? 'Tagihannya Rp 0, jadi nominal harus Rp 0.' : null
  if (status === 'LUNAS') {
    if (total === null) return n > 0 ? null : 'Isi nominal yang benar-benar diterima.'
    if (n > total) return `Nominal melebihi total tagihan (maks. ${rupiah(total)}). Catat kelebihan infaq terpisah dari kas qurban.`
    return n < total ? `Status Lunas harus sesuai total tagihan (${rupiah(total)}). Pilih DP bila bayar sebagian.` : null
  }
  if (n <= 0) return 'Nominal DP harus lebih dari Rp 0.'
  if (total === null) return null
  if (n >= total) return `Nominal sudah mencapai/melebihi tagihan (${rupiah(total)}). Ubah status ke Lunas.`
  return Math.floor(n / nama) + n % nama >= total / nama ? `Nominal DP terlalu dekat dengan tagihan untuk dibagi ke ${nama} nama. Kurangi beberapa rupiah.` : null
}

/** Isian awal nominal saat status bayar dipilih. DP kembali ke nominal asal bila masuk akal, selain itu dikosongkan. */
export const nominalAwal = (status: StatusBayar, total: number | null, asal: number): number | null =>
  status === 'BELUM_BAYAR' ? 0 : status === 'LUNAS' ? total ?? (asal || null) : asal > 0 && (total === null || asal < total) ? asal : null

/** Seperti galatBayar(), untuk nominal yang diakui pendaftar di formulir publik. */
export function galatTransfer(nominal: number | null, total: number | null): string | null {
  if (!nominal) return 'Isi nominal yang ditransfer, atau pilih Transfer Nanti.'
  if (nominal > MAX_RUPIAH) return PESAN_MAKS_RUPIAH
  return total !== null && nominal > total ? `Nominal melebihi total tagihan (maks. ${rupiah(total)}). Kelebihan untuk infaq silakan disampaikan ke panitia.` : null
}

/** Nama terbanyak dalam satu pendaftaran. Kambing: satu nama satu ekor. */
export const MAKS_NAMA: Record<JenisPilihan, number> = { SAPI_A: 7, SAPI_B: 7, KAMBING: 1 }

type Harga = Pick<PengaturanDaftar, 'harga_sapi_a' | 'harga_sapi_b' | 'harga_kambing'>
export const hargaPilihan = (p: Harga, jenis: JenisPilihan): number | null =>
  ({ SAPI_A: p.harga_sapi_a, SAPI_B: p.harga_sapi_b, KAMBING: p.harga_kambing })[jenis]
export const paketAktif = (p: PengaturanDaftar, jenis: JenisPilihan): boolean =>
  ({ SAPI_A: p.sapi_a_aktif, SAPI_B: p.sapi_b_aktif, KAMBING: p.kambing_aktif })[jenis]

/** Total satu pendaftaran; null bila harga belum diatur. Rumusnya sama dengan setujui_pendaftaran() di migrasi 014. */
export function totalTagihan(p: Harga, jenis: JenisPilihan, jumlah: number): number | null {
  const harga = hargaPilihan(p, jenis)
  // Penitipan sapi dihitung per ekor, bukan per nama
  return harga === null || jenis === 'SAPI_B' ? harga : harga * jumlah
}

/** Tagihan pendaftaran yang sudah masuk: harga saat mendaftar, bukan harga hari ini. Sama dengan setujui_pendaftaran() di migrasi 019. */
export const tagihanTersimpan = (p: Harga, d: Pick<PendaftaranMasuk, 'jenis_pilihan' | 'jumlah_slot' | 'total_tagihan_snapshot'>): number | null =>
  d.total_tagihan_snapshot ?? totalTagihan(p, d.jenis_pilihan, d.jumlah_slot)

/** Hitungan yang ditampilkan ke pendaftar, mis. "4 orang × Rp 3.500.000 = Rp 14.000.000". */
export function rincianTagihan(p: PengaturanDaftar, jenis: JenisPilihan, jumlah: number): string {
  const harga = hargaPilihan(p, jenis)
  const satuan = { SAPI_A: `${jumlah} orang`, SAPI_B: `1 ekor sapi titipan (${jumlah} nama)`, KAMBING: `${jumlah} ekor kambing` }[jenis]
  if (harga === null) return `${satuan} · biaya dikabari panitia`
  if (harga === 0) return `${satuan} · tanpa biaya`
  const total = rupiah(totalTagihan(p, jenis, jumlah) ?? 0)
  return jenis === 'SAPI_B' ? `${satuan} · Biaya pemotongan = ${total}` : `${satuan} × ${rupiah(harga)} = ${total}`
}

/** Hak daging pengqurban, atau null bila tidak dicantumkan. Satuannya tidak digandakan bila masjid sudah menulis "per orang" atau "tiap". */
export function jatahDaging(p: Pick<PengaturanDaftar, 'porsi_sapi' | 'porsi_kambing'>, jenis: JenisPilihan): string | null {
  const teks = (jenis === 'KAMBING' ? p.porsi_kambing : p.porsi_sapi)?.trim()
  if (!teks) return null
  return /\b(per|tiap|setiap|masing)\b/i.test(teks) ? teks : `${teks} / ${jenis === 'KAMBING' ? 'ekor' : 'pengqurban'}`
}

/** Label singkat untuk antrean panitia, mis. "Penitipan Sapi · 7 Nama". */
export const labelRombongan = (jenis: JenisPilihan, jumlah: number, titipKambing: boolean): string => ({
  SAPI_A: `Sapi Tipe A · ${jumlah} Orang`, SAPI_B: `Penitipan Sapi · ${jumlah} Nama`,
  KAMBING: `${titipKambing ? 'Penitipan Kambing' : 'Kambing Paket Masjid'} · ${jumlah} Ekor`,
})[jenis]

/** Isi kolom atas_nama lama: "Fulan (+3 lainnya)". */
export const ringkasNama = (nama: string[]): string => nama.length > 1 ? `${nama[0]} (+${nama.length - 1} lainnya)` : nama[0]

/** Isian "-" atau tanda baca saja berarti kosong. */
export const isiNyata = (teks: string | null): string | null => teks && /[\p{L}\p{N}]/u.test(teks) ? teks : null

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
