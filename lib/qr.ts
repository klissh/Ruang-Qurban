import QRCode from 'qrcode'

// Dipakai modal cetak saja (dimuat lewat next/dynamic). Jangan diimpor dari halaman.

/** Kotak hitam QR per baris: [kolom, baris, lebar] dalam satuan modul. Digambar sebagai vektor supaya tajam di ukuran kecil. */
export function kotakQr(token: string): { sisi: number; kotak: [number, number, number][] } {
  // Huruf besar memakai mode alfanumerik yang lebih padat, jadi koreksi galat Q (25%) tetap muat di QR kecil
  const { size, data } = QRCode.create(token.toUpperCase(), { errorCorrectionLevel: 'Q' }).modules
  const kotak: [number, number, number][] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!data[y * size + x]) continue
      const awal = x
      while (x + 1 < size && data[y * size + x + 1]) x++
      kotak.push([awal, y, x - awal + 1])
    }
  }
  return { sisi: size, kotak }
}

/** Zona tenang standar QR: tepi putih 4 modul di keempat sisi, di luar `ukuran` simbolnya. Token hampir selalu menjadi QR 25 modul (21 bila semuanya angka). */
const TEPI = 4
export const tepiQr = (ukuran: number) => ukuran * TEPI / 25

/** SVG siap sisip ke HTML cetak, sudah termasuk zona tenangnya; isinya hanya angka, tidak ada teks dari pengguna. */
export function svgQr(token: string, ukuran: number, satuan: 'mm' | 'px'): string {
  const { sisi, kotak } = kotakQr(token)
  const jalur = kotak.map(([x, y, w]) => `M${x} ${y}h${w}v1h-${w}z`).join('')
  const [kotakLuar, luar] = [sisi + 2 * TEPI, ukuran * (sisi + 2 * TEPI) / sisi]
  return `<svg class="qr" viewBox="${-TEPI} ${-TEPI} ${kotakLuar} ${kotakLuar}" shape-rendering="crispEdges" style="width:${luar}${satuan};height:${luar}${satuan};flex-shrink:0;display:block;background:#fff"><path fill="#000" d="${jalur}"/></svg>`
}

/** Hanya simbolnya: pemanggil yang menyisakan tepiQr() kosong di sekelilingnya. */
export function gambarQr(pdf: { setFillColor: (warna: string) => unknown; rect: (x: number, y: number, w: number, h: number, gaya: string) => unknown }, token: string, x: number, y: number, ukuran: number) {
  const { sisi, kotak } = kotakQr(token)
  const m = ukuran / sisi
  pdf.setFillColor('#000000')
  for (const [kx, ky, w] of kotak) pdf.rect(x + kx * m, y + ky * m, w * m, m, 'F')
}
