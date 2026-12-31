'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Download, Printer } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { PilihJenis } from '@/components/ui/kontrol'
import { TOMBOL } from '@/components/ui/gaya'
import { PESAN_POPUP_DIBLOKIR } from '@/lib/cetak'
import { cocokJenis, type FilterJenis } from '@/lib/lapangan'
import { gambarQr, svgQr } from '@/lib/qr'
import { escapeHtml } from '@/lib/utils'
import type { Hewan } from '@/types'

interface Props { data: { hewan: Hewan }[]; onClose: () => void; onBack?: () => void }

// Satu blok per hewan: tag kalung di kiri, 2 × 2 tag pengikat di kanan. Tiga blok per lembar A4 potret (mm).
const BAGIAN = ['KEPALA', 'KAKI', 'BUNTUT', 'KULIT/JEROAN']
const KERTAS = { w: 210, h: 297 }
const TEPI = 10
const CELAH = 2
const BLOK = 90
const KALUNG = 80
const TAG = { w: (KERTAS.w - 2 * TEPI - KALUNG - 2 * CELAH) / 2, h: (BLOK - CELAH) / 2 }
const PER_HALAMAN = 3
const LUBANG = 3   // jari-jari tanda lubang kabel tis
const QR_KALUNG = 38
const QR_TAG = 15
const BUKA_GARIS = 20 // lebar bukaan garis potong di bawah QR kecil
/** Lebar huruf tebal Arial/Helvetica kira-kira 0,68 em; kode panjang mengecil supaya tidak menabrak tepi. */
const hurufKode = (kode: string, lebar: number, maks: number) => Math.min(maks, Math.floor(lebar / (kode.length * 0.68 * 0.3528)))

function halamanHtml(hewan: Hewan[]): string {
  const lubang = `<span class="lubang"></span>`
  const blok = hewan.map((h) => {
    const kode = escapeHtml(h.kode_resi)
    return `<section class="blok">
      <div class="tag kalung">${lubang}
        <p class="kode" style="font-size:${hurufKode(h.kode_resi, KALUNG - 8, 44)}pt">${kode}</p>
        <p class="jenis">${h.jenis_hewan === 'SAPI' ? 'SAPI' : 'KAMBING'}</p>
        ${svgQr(h.qr_token, QR_KALUNG, 'mm')}
      </div>
      <div class="bagian">${BAGIAN.map((b) => `<div class="tag kecil">${lubang}
        <p class="kode" style="font-size:${hurufKode(h.kode_resi, TAG.w - 5, 22)}pt">${kode}</p>
        <p class="nama">${b}</p>
        ${svgQr(h.qr_token, QR_TAG, 'mm')}
      </div>`).join('')}</div>
    </section>`
  }).join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tag Kalung &amp; Bagian Hewan</title><style>
    @page { size:${KERTAS.w}mm ${KERTAS.h}mm; margin:${TEPI}mm }
    * { box-sizing:border-box; margin:0 }
    body { font-family:Arial,Helvetica,sans-serif; color:#000; background:#fff; width:${KERTAS.w - 2 * TEPI}mm }
    .blok { display:flex; gap:${CELAH}mm; height:${BLOK}mm; margin-bottom:${CELAH}mm; break-inside:avoid }
    .blok:nth-child(${PER_HALAMAN}n) { margin-bottom:0; break-after:page }
    .blok:last-child { break-after:auto }
    .bagian { display:grid; grid-template-columns:repeat(2,${TAG.w}mm); grid-auto-rows:${TAG.h}mm; gap:${CELAH}mm }
    .tag { position:relative; border:0.4mm solid #000; border-radius:3mm; display:flex; flex-direction:column; align-items:center; overflow:hidden }
    .kalung { width:${KALUNG}mm; padding-top:13mm }
    .kecil { padding-top:8.5mm; overflow:visible }
    /* Garis potong dibuka di bawah QR kecil: garis sedekat itu membuat jsQR gagal membaca dari jauh */
    .kecil::after { content:''; position:absolute; bottom:-0.6mm; left:50%; width:${BUKA_GARIS}mm; height:0.8mm; margin-left:-${BUKA_GARIS / 2}mm; background:#fff }
    .lubang { position:absolute; top:2mm; left:50%; width:${2 * LUBANG}mm; height:${2 * LUBANG}mm; margin-left:-${LUBANG}mm; border:0.3mm dashed #000; border-radius:50% }
    .kode { font-weight:900; line-height:1.05; white-space:nowrap }
    .jenis { font-size:14pt; font-weight:700; letter-spacing:1mm; margin-top:1mm }
    .nama { width:100%; margin-top:0.5mm; padding:0.6mm 0; background:#000; color:#fff; text-align:center; font-size:13pt; font-weight:900; line-height:1.1; -webkit-print-color-adjust:exact; print-color-adjust:exact }
  </style></head><body>${blok}</body></html>`
}

export default function TagHewanModal({ data, onClose, onBack }: Props) {
  const [jenis, setJenis] = useState<FilterJenis>('SEMUA')
  const [membuat, setMembuat] = useState(false)
  const semua = data.map((d) => d.hewan)
  const hewan = semua.filter((h) => cocokJenis(h, jenis))
  const pratinjau = useMemo(() => halamanHtml(data.map((d) => d.hewan).filter((h) => cocokJenis(h, jenis)).slice(0, PER_HALAMAN)), [data, jenis])

  function cetak() {
    const win = window.open('', '_blank')
    if (!win) { toast.error(PESAN_POPUP_DIBLOKIR, { duration: 8000 }); return }
    win.document.write(halamanHtml(hewan))
    win.document.close()
    win.onload = () => win.print()
  }

  async function unduh() {
    setMembuat(true)
    try {
      const { default: jsPDF } = await import('jspdf')
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
      pdf.setFont('helvetica', 'bold')

      const tag = (x: number, y: number, w: number, h: number) => {
        pdf.setDrawColor(0); pdf.setLineWidth(0.4); pdf.roundedRect(x, y, w, h, 3, 3)
        pdf.setLineWidth(0.3); pdf.setLineDashPattern([1, 1], 0); pdf.circle(x + w / 2, y + 2 + LUBANG, LUBANG)
        pdf.setLineDashPattern([], 0)
      }
      const teks = (isi: string, x: number, y: number, huruf: number) => {
        pdf.setFontSize(huruf); pdf.text(isi, x, y, { align: 'center' })
      }

      hewan.forEach((h, i) => {
        if (i > 0 && i % PER_HALAMAN === 0) pdf.addPage()
        const y = TEPI + (i % PER_HALAMAN) * (BLOK + CELAH)
        tag(TEPI, y, KALUNG, BLOK)
        pdf.setTextColor(0)
        teks(h.kode_resi, TEPI + KALUNG / 2, y + 28, hurufKode(h.kode_resi, KALUNG - 8, 44))
        teks(h.jenis_hewan === 'SAPI' ? 'SAPI' : 'KAMBING', TEPI + KALUNG / 2, y + 36, 14)
        gambarQr(pdf, h.qr_token, TEPI + (KALUNG - QR_KALUNG) / 2, y + 43, QR_KALUNG)

        BAGIAN.forEach((b, n) => {
          const tx = TEPI + KALUNG + CELAH + (n % 2) * (TAG.w + CELAH)
          const ty = y + Math.floor(n / 2) * (TAG.h + CELAH)
          tag(tx, ty, TAG.w, TAG.h)
          pdf.setFillColor('#ffffff'); pdf.rect(tx + (TAG.w - BUKA_GARIS) / 2, ty + TAG.h - 0.4, BUKA_GARIS, 0.8, 'F')
          pdf.setTextColor(0)
          teks(h.kode_resi, tx + TAG.w / 2, ty + 15.5, hurufKode(h.kode_resi, TAG.w - 5, 24))
          pdf.setFillColor('#000000'); pdf.rect(tx, ty + 17.5, TAG.w, 6.4, 'F')
          pdf.setTextColor(255); teks(b, tx + TAG.w / 2, ty + 22.3, 13)
          gambarQr(pdf, h.qr_token, tx + (TAG.w - QR_TAG) / 2, ty + 26.4, QR_TAG)
        })
      })
      pdf.save('tag-hewan-qurban.pdf')
    } finally { setMembuat(false) }
  }

  return (
    <Modal judul="Tag Kalung & Bagian Hewan" keterangan="Per hewan: 1 tag kalung dan 4 tag pengikat. Cetak di PVC atau kertas tahan air, lubangi di lingkaran putus-putus." lebar="max-w-4xl" onClose={onClose} onBack={onBack}
      kaki={<>
        <button type="button" onClick={unduh} disabled={membuat || !hewan.length} className={`${TOMBOL.sekunder} px-3`}><Download size={16} aria-hidden /> {membuat ? 'Membuat PDF...' : 'Unduh PDF'}</button>
        <button type="button" onClick={cetak} disabled={!hewan.length} className={TOMBOL.utama}><Printer size={16} aria-hidden /> Print</button>
      </>}>
      <PilihJenis nilai={jenis} onPilih={setJenis} jumlah={(f) => semua.filter((h) => cocokJenis(h, f)).length} />
      <p className="my-3 text-sm text-muted">{hewan.length} hewan, {hewan.length * 5} tag, {Math.ceil(hewan.length / PER_HALAMAN)} lembar A4. Pratinjau lembar pertama:</p>
      <div className="overflow-x-auto rounded-xl border border-line bg-white p-2">
        <iframe title="Pratinjau tag hewan" sandbox="" srcDoc={pratinjau} className="block h-[1050px] w-[735px] border-0" />
      </div>
    </Modal>
  )
}
