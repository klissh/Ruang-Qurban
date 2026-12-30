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

/** SVG siap sisip ke HTML cetak; isinya hanya angka, tidak ada teks dari pengguna. */
export function svgQr(token: string, ukuran: string): string {
  const { sisi, kotak } = kotakQr(token)
  const jalur = kotak.map(([x, y, w]) => `M${x} ${y}h${w}v1h-${w}z`).join('')
  return `<svg class="qr" viewBox="0 0 ${sisi} ${sisi}" shape-rendering="crispEdges" style="width:${ukuran};height:${ukuran};flex-shrink:0;display:block"><path fill="#000" d="${jalur}"/></svg>`
}

export function gambarQr(pdf: { setFillColor: (warna: string) => unknown; rect: (x: number, y: number, w: number, h: number, gaya: string) => unknown }, token: string, x: number, y: number, ukuran: number) {
  const { sisi, kotak } = kotakQr(token)
  const m = ukuran / sisi
  pdf.setFillColor('#000000')
  for (const [kx, ky, w] of kotak) pdf.rect(x + kx * m, y + ky * m, w * m, m, 'F')
}
