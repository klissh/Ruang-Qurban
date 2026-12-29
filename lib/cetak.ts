import type { jsPDF } from 'jspdf'

export const PESAN_POPUP_DIBLOKIR = 'Jendela cetak diblokir browser. Izinkan popup untuk situs ini, atau pakai tombol Unduh PDF.'

type Pengukur = Pick<jsPDF, 'setFontSize' | 'splitTextToSize' | 'getTextWidth'>

/**
 * Bungkus teks ke dalam kotak (mm), huruf mengecil bertahap hanya bila ruang tidak cukup.
 * Bila di ukuran terkecil pun tidak muat, baris terakhir diberi elipsis. Atur jenis huruf sebelum memanggil.
 */
export function muatTeks(pdf: Pengukur, teks: string, kotak: {
  lebar: number; tinggi: number; maks: number; min: number; spasi: number
}): { huruf: number; tinggiBaris: number; baris: string[] } {
  for (let huruf = kotak.maks; ; huruf -= 0.5) {
    pdf.setFontSize(huruf)
    const tinggiBaris = huruf * kotak.spasi
    const baris = pdf.splitTextToSize(teks, kotak.lebar) as string[]
    const muat = Math.max(1, Math.floor(kotak.tinggi / tinggiBaris))
    if (baris.length <= muat) return { huruf, tinggiBaris, baris }
    if (huruf > kotak.min) continue

    let akhir = baris[muat - 1]
    while (pdf.getTextWidth(akhir + '…') > kotak.lebar && akhir.length > 1) akhir = akhir.slice(0, -1)
    return { huruf, tinggiBaris, baris: [...baris.slice(0, muat - 1), akhir + '…'] }
  }
}
