import { MAKS_BUKTI, MIME_BUKTI } from '@/lib/pendaftaran'

const SISI_MAKS = 1400
const TARGET = 200 * 1024

const keBlob = (kanvas: HTMLCanvasElement, tipe: string, mutu: number) =>
  new Promise<Blob | null>((selesai) => kanvas.toBlob(selesai, tipe, mutu))

/** Kecilkan foto di browser sebelum diunggah. Bila browser tidak sanggup, foto asli dipakai selama memenuhi batas server. */
export async function kompresGambar(asli: File): Promise<Blob> {
  const cadangan = () => {
    if (!(asli.type in MIME_BUKTI)) throw new Error('Pilih foto berformat JPG, PNG, atau WebP')
    if (asli.size > MAKS_BUKTI) throw new Error('Foto terlalu besar. Pilih foto di bawah 2 MB atau kirim tangkapan layar.')
    return asli
  }
  try {
    const gambar = await createImageBitmap(asli)
    const skala = Math.min(1, SISI_MAKS / Math.max(gambar.width, gambar.height))
    const kanvas = document.createElement('canvas')
    kanvas.width = Math.max(1, Math.round(gambar.width * skala))
    kanvas.height = Math.max(1, Math.round(gambar.height * skala))
    const ctx = kanvas.getContext('2d')
    if (!ctx) return cadangan()
    // PNG transparan akan menjadi hitam di JPEG
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, kanvas.width, kanvas.height)
    ctx.drawImage(gambar, 0, 0, kanvas.width, kanvas.height)
    gambar.close()

    let hasil: Blob | null = null
    for (const mutu of [0.8, 0.65, 0.5, 0.35]) {
      hasil = await keBlob(kanvas, 'image/webp', mutu)
      // Safari lama tidak bisa membuat WebP dan diam-diam memberi PNG
      if (hasil?.type !== 'image/webp') hasil = await keBlob(kanvas, 'image/jpeg', mutu)
      if (hasil && hasil.size <= TARGET) break
    }
    if (!hasil || hasil.size > MAKS_BUKTI) return cadangan()
    return hasil.size < asli.size || !(asli.type in MIME_BUKTI) ? hasil : asli
  } catch {
    return cadangan()
  }
}
