'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import Modal from '@/components/ui/Modal'
import { INPUT, LABEL, TOMBOL } from '@/components/ui/gaya'
import { Printer, Download} from 'lucide-react'
import type { Hewan, Jamaah as JamaahDasar, PermintaanTampil } from '@/types'
import { teksPermintaanCatatan } from '@/lib/permintaan'
import { escapeHtml } from '@/lib/utils'
import { muatTeks, PESAN_POPUP_DIBLOKIR } from '@/lib/cetak'
import { gambarQr, svgQr, tepiQr } from '@/lib/qr'
import { nomorJamaah } from '@/lib/lapangan'
import { METODE_AMBIL } from '@/lib/statusLabels'

type Jamaah = JamaahDasar & { permintaan?: PermintaanTampil[] }
interface LabelData { hewan: Hewan; jamaah: Jamaah[] }
interface LabelItem { hewan: Hewan; jamaah: Jamaah; nomorUrut: number }

/** Permintaan ditulis lebih dulu: bila labelnya sempit, yang terpotong catatannya. */
const catatanLabel = (j: Jamaah) => (j.permintaan?.length ? 'Permintaan: ' : '') + teksPermintaanCatatan(j)

// Ambil angka dari kode_resi, mis. "KMB-014" -> 14
function extractKodeNumber(kode: string): number {
  const match = kode.match(/(\d+)$/)
  return match ? parseInt(match[1], 10) : 0
}
interface Config { lebarMm: number; tinggiMm: number; kolomPerBaris: number }
interface Props { data: LabelData[]; onClose: () => void; onBack?: () => void }

const DEFAULT_CONFIG: Config = { lebarMm: 85.6, tinggiMm: 53.98, kolomPerBaris: 2 }
const MM_TO_PX = 3.7795
/** Sisi QR (mm): cukup besar untuk kamera HP, mengecil bila label dibuat lebih pendek. */
const sisiQr = (tinggiMm: number) => Math.min(13, tinggiMm * 0.25)

const PAPER_SIZES = {
  A4:     { w: 210,   h: 297,   label: 'A4 (210 × 297 mm)'     },
  F4:     { w: 215.9, h: 330.2, label: 'F4 (216 × 330 mm)'     },
  Letter: { w: 215.9, h: 279.4, label: 'Letter (216 × 279 mm)' },
} as const
type PaperKey = keyof typeof PAPER_SIZES

function kecilkan(p: HTMLElement, minimal: number, kepenuhan: () => boolean) {
  p.style.fontSize = ''
  let huruf = parseFloat(p.ownerDocument.defaultView!.getComputedStyle(p).fontSize)
  while (huruf > minimal && kepenuhan()) p.style.fontSize = `${huruf -= 0.5}px`
}

/** Di layar dan di jendela print: huruf nama lalu alamat mengecil, hanya bila QR atau alamatnya tidak muat. */
function muatkanAlamat(p: HTMLElement | null) {
  const kotak = p?.parentElement
  const nama = kotak?.parentElement?.querySelector<HTMLElement>('.nama')
  if (!p || !kotak || !nama) return
  const tinggiQr = kotak.querySelector('.qr')?.getBoundingClientRect().height ?? 0
  kecilkan(nama, 9, () => kotak.getBoundingClientRect().height < tinggiQr + 3)
  kecilkan(p, 8.5, () => p.offsetHeight > kotak.clientHeight)
}

// ─── Label Card — putih bersih, teks mengisi ruang ───────────────────────────
function LabelCard({ hewan, jamaah, nomorUrut, lw, lh }: {
  hewan: Hewan; jamaah: Jamaah; nomorUrut: number; lw: number; lh: number
}) {
  const wpx = lw * MM_TO_PX
  const hpx = lh * MM_TO_PX

  return (
    <div
      style={{ width: wpx, height: hpx, flexShrink: 0, boxSizing: 'border-box' }}
      className="border border-gray-800 bg-white flex flex-col overflow-hidden"
    >
      {/* Kode hewan + nomor urut pengurban — putih, no ink fill */}
      <div className="flex items-center justify-between px-[6px] py-[3px] border-b-2 border-gray-800 flex-shrink-0">
        <span className="font-extrabold text-[18px] tracking-[0.5px] font-sans leading-none text-black">
          {jamaah.kode_jamaah ?? hewan.kode_resi}
        </span>
        <span className="font-extrabold text-[18px] font-sans uppercase tracking-[0.5px] leading-none text-black">
          NO. {nomorUrut}
        </span>
      </div>

      {/* Nama */}
      <div className="px-[6px] py-[3px] border-b border-gray-300 flex-shrink-0">
        <p className="nama font-bold text-[15px] leading-[1.25] text-gray-900 break-words">
          {jamaah.nama_lengkap}
        </p>
        {jamaah.atas_nama && (
          <p className="text-[10.5px] text-gray-500 leading-tight mt-[1px]">
            a/n {jamaah.atas_nama}
          </p>
        )}
      </div>

      {/* Alamat — flex-1, center vertikal agar alamat pendek tidak numpuk di atas */}
      <div className="px-[6px] pt-[2px] flex-1 overflow-hidden flex items-center justify-between gap-[6px]">
        <p ref={muatkanAlamat} className="min-w-0 text-[13.5px] leading-[1.4] text-gray-700 break-words whitespace-normal">
          {jamaah.alamat_lengkap ?? '—'}
        </p>
        {/* Isi SVG hanya angka dari token, bukan teks pengguna */}
        <div className="flex-shrink-0" dangerouslySetInnerHTML={{ __html: svgQr(jamaah.qr_token, sisiQr(lh) * MM_TO_PX, 'px') }} />
      </div>

      {catatanLabel(jamaah) && (
        <div className="px-[6px] py-[2px] border-t border-gray-300 flex-shrink-0">
          <p className="line-clamp-2 text-[11.5px] font-bold leading-[1.25] text-gray-900 break-words">{catatanLabel(jamaah)}</p>
        </div>
      )}

      {/* Telepon + metode ambil — selalu di bawah */}
      <div className="flex items-center justify-between gap-2 px-[6px] py-[3px] border-t border-gray-300 flex-shrink-0">
        <p className="text-[14px] font-bold text-gray-900 leading-none">{jamaah.no_hp && `Telp. ${jamaah.no_hp}`}</p>
        <span className="whitespace-nowrap border border-gray-800 px-[4px] py-[2px] text-[10px] font-extrabold leading-none text-black">
          {METODE_AMBIL[jamaah.metode_ambil].cetak}
        </span>
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function LabelPVCModal({ data, onClose, onBack }: Props) {
  const [config, setConfig] = useState<Config>(DEFAULT_CONFIG)
  const [paperKey, setPaperKey] = useState<PaperKey>('A4')
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait')
  const [isGenerating, setIsGenerating] = useState(false)
  const [zoomFactor, setZoomFactor] = useState(1.0)

  // 1 label per jamaah (flatMap)
  // Kambing: nomor urut = angka dari kode_resi (KMB-014 -> 14)
  // Sapi: nomor urut = nomor di kode_jamaah (SAPI-A01-3 -> 3), tetap sama walau ada jamaah lain yang dihapus
  const labels: LabelItem[] = data.flatMap(({ hewan, jamaah }) =>
    jamaah.map((j, idx) => ({
      hewan,
      jamaah: j,
      nomorUrut: hewan.jenis_hewan === 'SAPI' ? nomorJamaah(j, idx) : extractKodeNumber(hewan.kode_resi),
    }))
  )

  const paperW = orientation === 'portrait' ? PAPER_SIZES[paperKey].w : PAPER_SIZES[paperKey].h
  const paperH = orientation === 'portrait' ? PAPER_SIZES[paperKey].h : PAPER_SIZES[paperKey].w
  const paperWpx = paperW * MM_TO_PX
  const paperHpx = paperH * MM_TO_PX

  const marginMm = 10, gapMm = 2
  const cols = config.kolomPerBaris
  const lw = config.lebarMm, lh = config.tinggiMm
  const usableW = paperW - 2 * marginMm
  const fitsInPaper = cols * lw + (cols - 1) * gapMm <= usableW
  const autoFitLw = Math.floor(((usableW - (cols - 1) * gapMm) / cols) * 10) / 10
  const rowsPerPage = Math.max(1, Math.floor((paperH - 2 * marginMm + gapMm) / (lh + gapMm)))
  const labelsPerPage = cols * rowsPerPage
  const totalPages = Math.ceil(Math.max(1, labels.length) / labelsPerPage)

  const MAX_W = 580, MAX_H = 680
  const previewScale = Math.min(MAX_W / paperWpx, MAX_H / paperHpx, 1)
  const effectiveScale = previewScale * zoomFactor

  const firstPageLabels = labels.slice(0, labelsPerPage)

  // ── Print HTML ────────────────────────────────────────────────────────────
  function buildPrintHTML() {
    const labelHTMLs = labels.map(({ hewan, jamaah, nomorUrut }) => `
      <div style="width:${lw}mm;height:${lh}mm;border:1px solid #1f2937;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;break-inside:avoid;font-family:Arial,Helvetica,sans-serif;background:white">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:3px 6px;border-bottom:2px solid #1f2937;flex-shrink:0">
          <span style="font-weight:800;font-size:17px;letter-spacing:0.5px;color:#000;line-height:1">${escapeHtml(jamaah.kode_jamaah ?? hewan.kode_resi)}</span>
          <span style="font-weight:800;font-size:17px;letter-spacing:0.5px;color:#000;line-height:1;text-transform:uppercase">NO. ${nomorUrut}</span>
        </div>
        <div style="padding:3px 6px;border-bottom:1px solid #d1d5db;flex-shrink:0">
          <p class="nama" style="font-weight:700;line-height:1.25;margin:0;color:#111;word-break:break-word">${escapeHtml(jamaah.nama_lengkap)}</p>
          ${jamaah.atas_nama ? `<p style="font-size:10.5px;color:#6b7280;margin:2px 0 0;line-height:1.25">a/n ${escapeHtml(jamaah.atas_nama)}</p>` : ''}
        </div>
        <div style="padding:2px 6px;flex:1;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:6px">
          <p class="alamat" style="min-width:0;line-height:1.4;margin:0;color:#374151;word-break:break-word;white-space:normal">${escapeHtml(jamaah.alamat_lengkap ?? '—')}</p>
          ${svgQr(jamaah.qr_token, sisiQr(lh), 'mm')}
        </div>
        ${catatanLabel(jamaah) ? `<div style="padding:2px 6px;border-top:1px solid #d1d5db;flex-shrink:0"><p style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:11.5px;font-weight:700;color:#111;margin:0;line-height:1.25;word-break:break-word">${escapeHtml(catatanLabel(jamaah))}</p></div>` : ''}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 6px;border-top:1px solid #d1d5db;flex-shrink:0">
          <p style="font-size:13.5px;font-weight:700;color:#111;margin:0;line-height:1.25">${jamaah.no_hp ? `Telp. ${escapeHtml(jamaah.no_hp)}` : ''}</p>
          <span style="white-space:nowrap;border:1px solid #1f2937;padding:2px 4px;font-size:10px;font-weight:800;line-height:1;color:#000">${METODE_AMBIL[jamaah.metode_ambil].cetak}</span>
        </div>
      </div>`).join('')

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size:${paperW}mm ${paperH}mm; margin:${marginMm}mm }
      body { margin:0 }
      .nama { font-size:14.5px }
      .alamat { font-size:13px }
      .grid { display:grid; grid-template-columns:repeat(${cols},${lw}mm); gap:${gapMm}mm }
    </style></head><body><div class="grid">${labelHTMLs}</div></body></html>`
  }

  function handlePrint() {
    const win = window.open('', '_blank')
    if (!win) { toast.error(PESAN_POPUP_DIBLOKIR, { duration: 8000 }); return }
    win.document.write(buildPrintHTML())
    win.document.close()
    win.onload = () => {
      win.document.querySelectorAll<HTMLElement>('.alamat').forEach(muatkanAlamat)
      win.print()
    }
  }

  // ── PDF (jsPDF) ───────────────────────────────────────────────────────────
  async function handleDownloadPDF() {
    setIsGenerating(true)
    try {
      const { default: jsPDF } = await import('jspdf')
      const fmt = paperKey === 'A4' ? 'a4' : paperKey === 'Letter' ? 'letter'
        : [PAPER_SIZES[paperKey].w, PAPER_SIZES[paperKey].h] as [number, number]
      const pdf = new jsPDF({ orientation, unit: 'mm', format: fmt, compress: true })

      labels.forEach(({ hewan, jamaah, nomorUrut }, idx) => {
        if (idx > 0 && idx % labelsPerPage === 0) pdf.addPage()
        const pos = idx % labelsPerPage
        const col = pos % cols
        const row = Math.floor(pos / cols)
        const x = marginMm + col * (lw + gapMm)
        const y = marginMm + row * (lh + gapMm)

        // ── Border luar ───────────────────────────────────────────────────
        pdf.setDrawColor(31, 41, 55); pdf.setLineWidth(0.3)
        pdf.rect(x, y, lw, lh)

        // ── Kode hewan + nomor urut pengurban (putih, no fill) ────────────
        const headerH = 8.5
        const hpH = 6
        const CATATAN_H = 8
        const qr = sisiQr(lh)
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.setTextColor(0)
        pdf.text(jamaah.kode_jamaah ?? hewan.kode_resi, x + 2.5, y + 5, { charSpace: 0.25 })
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.setTextColor(0)
        pdf.text(`NO. ${nomorUrut}`, x + lw - 2.5, y + 5, { align: 'right' })

        // Garis tebal di bawah header
        pdf.setDrawColor(31, 41, 55); pdf.setLineWidth(0.5)
        pdf.line(x, y + headerH, x + lw, y + headerH)
        pdf.setLineWidth(0.1)

        // ── Nama ──────────────────────────────────────────────────────────
        pdf.setFont('helvetica', 'bold'); pdf.setTextColor(0)
        const nama = muatTeks(pdf, jamaah.nama_lengkap, { lebar: lw - 5, tinggi: Math.min(lh * 0.28, lh - headerH - hpH - 6 - qr - (jamaah.atas_nama ? 5 : 0) - (catatanLabel(jamaah) ? CATATAN_H : 0)), maks: 13, min: 7, spasi: 0.43 })
        let curY = y + headerH + nama.huruf * 0.346
        nama.baris.forEach((line) => {
          pdf.text(line, x + 2.5, curY); curY += nama.tinggiBaris
        })
        if (jamaah.atas_nama) {
          pdf.setFont('helvetica', 'italic'); pdf.setTextColor(120)
          const an = muatTeks(pdf, `a/n ${jamaah.atas_nama}`, { lebar: lw - 5, tinggi: 6, maks: 9.5, min: 6.5, spasi: 0.43 })
          an.baris.forEach((line) => {
            pdf.text(line, x + 2.5, curY); curY += an.tinggiBaris
          })
          curY += 0.7
        }

        // Garis tipis pemisah nama - alamat (beri jarak ekstra agar tidak nabrak teks alamat)
        pdf.setDrawColor(200); pdf.line(x, curY, x + lw, curY)
        curY += 2.5

        // ── Alamat (di-center vertikal di ruang tersisa agar alamat pendek
        //     tidak numpuk di atas dengan sisa ruang kosong di bawah).
        //     Font alamat otomatis mengecil bertahap HANYA jika ruang benar-
        //     benar tidak cukup, supaya alamat/telepon tidak pernah terpotong. ──
        // Baris bawah (telepon + metode ambil) selalu ada; catatan khusus tepat di atasnya
        const addrAreaTop = curY
        const addrAreaBottom = y + lh - hpH - 1.5 - (catatanLabel(jamaah) ? CATATAN_H : 0)
        const addrAreaHeight = Math.max(4, addrAreaBottom - addrAreaTop)
        const addrText = jamaah.alamat_lengkap ?? '—'

        pdf.setFont('helvetica', 'normal'); pdf.setTextColor(55)
        const alamat = muatTeks(pdf, addrText, { lebar: lw - 5 - qr - tepiQr(qr), tinggi: addrAreaHeight, maks: 11.5, min: 6.5, spasi: 0.41 })
        const addrExtraSpace = Math.max(0, addrAreaHeight - alamat.baris.length * alamat.tinggiBaris)
        let addrY = addrAreaTop + addrExtraSpace / 2 + alamat.huruf * 0.29
        alamat.baris.forEach((line) => {
          pdf.text(line, x + 2.5, addrY); addrY += alamat.tinggiBaris
        })
        // Kotak alamat setinggi minimal QR; teks nama di atas yang mengalah
        gambarQr(pdf, jamaah.qr_token, x + lw - 2.5 - qr, addrAreaTop + (addrAreaHeight - qr) / 2 - 0.5, qr) // tepat di tengah dua garis pembatasnya

        // ── Catatan khusus ────────────────────────────────────────────────
        const hpY = y + lh - 1.8
        pdf.setDrawColor(200); pdf.line(x, hpY - 4.2, x + lw, hpY - 4.2)
        if (catatanLabel(jamaah)) {
          const batas = hpY - 4.2 - CATATAN_H
          pdf.line(x, batas, x + lw, batas)
          pdf.setFont('helvetica', 'bold'); pdf.setTextColor(0)
          const catatan = muatTeks(pdf, catatanLabel(jamaah), { lebar: lw - 5, tinggi: CATATAN_H - 0.8, maks: 9.5, min: 7.5, spasi: 0.4 })
          catatan.baris.forEach((line, i) => pdf.text(line, x + 2.5, batas + catatan.huruf * 0.346 + 0.3 + i * catatan.tinggiBaris))
        }

        // ── Telepon + metode ambil ────────────────────────────────────────
        pdf.setFont('helvetica', 'bold'); pdf.setTextColor(0)
        const metode = METODE_AMBIL[jamaah.metode_ambil].cetak
        pdf.setFontSize(8)
        const lebarMetode = pdf.getTextWidth(metode) + 2.4
        pdf.setDrawColor(31, 41, 55); pdf.rect(x + lw - 2 - lebarMetode, hpY - 3.2, lebarMetode, 3.9)
        pdf.text(metode, x + lw - 2 - lebarMetode / 2, hpY - 0.25, { align: 'center' })
        if (jamaah.no_hp) {
          pdf.setFontSize(11.5)
          pdf.text(`Telp. ${jamaah.no_hp}`, x + 2.5, hpY)
        }
        pdf.setDrawColor(0)
      })

      pdf.save('label-qurban.pdf')
    } finally { setIsGenerating(false) }
  }

  return (
    <Modal judul="Cetak Label PVC" lebar="max-w-6xl" onClose={onClose} onBack={onBack}
      kaki={<>
          <button type="button" onClick={handleDownloadPDF} disabled={isGenerating} className={`${TOMBOL.sekunder} px-3`}><Download size={16} aria-hidden /> {isGenerating ? 'Membuat PDF...' : 'Unduh PDF'}</button>
          <button type="button" onClick={handlePrint} className={TOMBOL.utama}><Printer size={16} aria-hidden /> Print</button>
      </>}>
        <div className="-mx-5 -my-4 flex flex-col sm:h-[calc(100dvh-12rem)] sm:flex-row">

          {/* ── Settings ─────────────────────────────────────────────────── */}
          <div className="w-full sm:w-64 flex-shrink-0 border-b sm:border-b-0 sm:border-r border-line p-5 space-y-5 overflow-y-auto">

            <div>
              <p className="text-xs font-semibold text-muted uppercase tracking-wide mb-3">Kertas</p>
              <div className="space-y-3">
                <div>
                  <label htmlFor="pvc-kertas" className={LABEL}>Ukuran</label>
                  <select id="pvc-kertas" value={paperKey} onChange={e => setPaperKey(e.target.value as PaperKey)}
                    className={INPUT}>
                    {(Object.keys(PAPER_SIZES) as PaperKey[]).map(k => (
                      <option key={k} value={k}>{PAPER_SIZES[k].label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <p className={LABEL}>Orientasi</p>
                  <div role="group" aria-label="Orientasi" className="flex gap-2">
                    {(['portrait', 'landscape'] as const).map(o => (
                      <button key={o} type="button" aria-pressed={orientation === o} onClick={() => setOrientation(o)}
                        className={`min-h-11 flex-1 cursor-pointer text-sm rounded-xl border font-medium transition ${orientation === o ? 'bg-primary-solid border-primary-solid text-white' : 'border-line text-body hover:border-line-strong'}`}>
                        {o === 'portrait' ? 'Potret' : 'Landscape'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-muted uppercase tracking-wide mb-3">Ukuran Label</p>
              <div className="space-y-3">
                <div>
                  <label htmlFor="pvc-lebar" className={LABEL}>Lebar (mm)</label>
                  <input id="pvc-lebar" type="number" value={config.lebarMm}
                    onChange={e => setConfig(c => ({ ...c, lebarMm: +e.target.value }))}
                    className={INPUT} />
                </div>
                <div>
                  <label htmlFor="pvc-tinggi" className={LABEL}>Tinggi (mm)</label>
                  <input id="pvc-tinggi" type="number" value={config.tinggiMm}
                    onChange={e => setConfig(c => ({ ...c, tinggiMm: +e.target.value }))}
                    className={INPUT} />
                </div>
                <div>
                  <label htmlFor="pvc-kolom" className={LABEL}>Kolom per baris</label>
                  <select id="pvc-kolom" value={config.kolomPerBaris}
                    onChange={e => setConfig(c => ({ ...c, kolomPerBaris: +e.target.value }))}
                    className={INPUT}>
                    {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n} kolom</option>)}
                  </select>
                </div>
                <button onClick={() => setConfig(DEFAULT_CONFIG)}
                  type="button" className="min-h-11 cursor-pointer text-left text-sm font-semibold text-primary-text hover:underline">
                  Reset ke default (85.6 × 53.98mm)
                </button>
              </div>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-line">
              {!fitsInPaper && (
                <div className="bg-(--proses-soft) border border-(--proses-line) rounded-lg p-2.5">
                  <p className="text-(--proses) font-medium text-[11px]">⚠ Label terlalu lebar</p>
                  <p className="text-(--proses) text-[10px] mt-0.5">
                    {cols} kol × {lw}mm = {(cols * lw).toFixed(1)}mm,<br />
                    maks {usableW.toFixed(0)}mm
                  </p>
                  <button
                    onClick={() => setConfig(c => ({ ...c, lebarMm: autoFitLw }))}
                    className="mt-1.5 min-h-11 w-full cursor-pointer rounded-lg bg-primary-solid text-xs font-semibold text-white hover:bg-primary-solid-hover">
                    Auto-fit → {autoFitLw}mm
                  </button>
                </div>
              )}
              <p className="text-xs text-muted">
                {labels.length} label • {labelsPerPage}/hal •{' '}
                <span className="font-medium text-body">{totalPages} hal.</span>
              </p>
              <p className="text-xs text-muted">{paperW.toFixed(0)} × {paperH.toFixed(0)} mm</p>
            </div>
          </div>

          {/* ── Preview ───────────────────────────────────────────────────── */}
          <div className="hidden sm:flex sm:flex-col flex-1 overflow-auto bg-surface-3 p-6">
            <div className="flex items-center justify-between mb-4">
              <p className="text-xs text-muted">
                Preview hal. 1{totalPages > 1 ? ` dari ${totalPages}` : ''}
              </p>
              <div className="flex items-center bg-surface border border-line rounded-lg shadow-sm overflow-hidden">
                <button type="button" aria-label="Perkecil" onClick={() => setZoomFactor(z => Math.max(0.25, +(z - 0.25).toFixed(2)))}
                  disabled={zoomFactor <= 0.25}
                  className="min-h-11 min-w-11 cursor-pointer text-sm font-bold text-body hover:bg-surface-3 disabled:text-muted transition border-r border-line">−</button>
                <span className="px-3 py-1.5 text-xs font-medium text-body min-w-[52px] text-center select-none">
                  {Math.round(effectiveScale * 100)}%
                </span>
                <button type="button" aria-label="Perbesar" onClick={() => setZoomFactor(z => Math.min(4.0, +(z + 0.25).toFixed(2)))}
                  disabled={zoomFactor >= 4.0}
                  className="min-h-11 min-w-11 cursor-pointer text-sm font-bold text-body hover:bg-surface-3 disabled:text-muted transition border-l border-line">+</button>
                <button onClick={() => setZoomFactor(1.0)}
                  className="min-h-11 min-w-11 cursor-pointer text-xs text-muted hover:bg-surface-3 transition border-l border-line">Fit</button>
              </div>
            </div>

            <div className="flex justify-center">
              <div style={{ width: paperWpx * effectiveScale, height: paperHpx * effectiveScale, position: 'relative', flexShrink: 0 }}
                className="shadow-2xl">
                <div style={{
                  width: paperWpx, height: paperHpx,
                  position: 'absolute', top: 0, left: 0,
                  transform: `scale(${effectiveScale})`, transformOrigin: 'top left',
                  background: 'white', overflow: 'hidden',
                }}>
                  <div style={{
                    position: 'absolute',
                    top: marginMm * MM_TO_PX, left: marginMm * MM_TO_PX,
                    right: marginMm * MM_TO_PX, bottom: marginMm * MM_TO_PX,
                  }}>
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${cols}, ${lw * MM_TO_PX}px)`,
                      gap: gapMm * MM_TO_PX,
                    }}>
                      {firstPageLabels.map(({ hewan, jamaah, nomorUrut }, idx) => (
                        <LabelCard key={idx} hewan={hewan} jamaah={jamaah} nomorUrut={nomorUrut} lw={lw} lh={lh} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {totalPages > 1 && (
              <p className="text-xs text-muted mt-4 text-center">
                {labels.length - firstPageLabels.length} label lagi di {totalPages - 1} halaman berikutnya
              </p>
            )}
          </div>
        </div>
    </Modal>
  )
}
