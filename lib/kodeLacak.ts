// Bentuk kode yang bisa dilacak di /tracking. Dipakai server maupun browser, jadi tanpa node:crypto.
// Pembuat kodenya di lib/tracking-code.ts. Diuji: node --test lib/kodeLacak.test.mjs

// XXXX-XXXX-XXXX untuk semua kode baru; XXXX-XXXX (hewan) dan DFT-XXXX-XXXX (pendaftaran) terbit sebelum migrasi 017
const KODE_LACAK = /^([A-Z0-9]{4}(-[A-Z0-9]{4}){1,2}|DFT(-[A-Z0-9]{4}){2})$/
export const PESAN_FORMAT_KODE = 'Kode belum lengkap. Kode lacak berbentuk XXXX-XXXX-XXXX. Kode lama berbentuk XXXX-XXXX atau DFT-XXXX-XXXX.'
export const PESAN_KODE_TIDAK_ADA = 'Kode tidak ditemukan. Periksa kembali kode Anda.'

export const kodeSah = (kode: string) => KODE_LACAK.test(kode)

const bersih = (teks: string) => teks.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
const berempat = (k: string) => k.match(/.{1,4}/g)?.join('-') ?? ''

/** Tanda hubung dipasang sendiri selama mengetik atau menempel. Kode 12 huruf bisa kebetulan diawali DFT. */
export function formatKodeLacak(teks: string): string {
  const k = bersih(teks)
  return k.startsWith('DFT') && k.length > 3 && k.length < 12 ? `DFT-${berempat(k.slice(3))}` : berempat(k)
}

/** Kode siap dicari. Tepat 8 huruf-angka selalu kode hewan lama, yang juga bisa kebetulan diawali DFT. */
export function kodeDicari(teks: string): string {
  const k = bersih(teks)
  return k.length === 8 ? berempat(k) : formatKodeLacak(k)
}
