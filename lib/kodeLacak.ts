// Kode yang bisa dilacak di /tracking: kode resi hewan (XXXX-XXXX) dan kode pendaftaran (DFT-XXXX-XXXX).
// Dipakai server maupun browser. Diuji: node --test lib/kodeLacak.test.mjs

export const KODE_RESI = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/
export const KODE_DAFTAR = /^DFT-[A-Z0-9]{4}-[A-Z0-9]{4}$/
export const PESAN_FORMAT_KODE = 'Format kode tidak valid. Kode resi hewan berbentuk XXXX-XXXX, kode pendaftaran berbentuk DFT-XXXX-XXXX.'

const bersih = (teks: string) => teks.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Tanda hubung dipasang sendiri selama mengetik atau menempel. */
export function formatKodeLacak(teks: string): string {
  const k = bersih(teks)
  const bagian = k.startsWith('DFT') && k.length > 3 ? ['DFT', k.slice(3, 7), k.slice(7, 11)] : [k.slice(0, 4), k.slice(4, 8)]
  return bagian.filter(Boolean).join('-')
}

/** Kode siap dicari. Tepat 8 huruf-angka selalu kode resi, karena kode resi acak bisa kebetulan diawali DFT. */
export function kodeDicari(teks: string): string {
  const k = bersih(teks)
  return k.length === 8 ? `${k.slice(0, 4)}-${k.slice(4)}` : formatKodeLacak(k)
}
