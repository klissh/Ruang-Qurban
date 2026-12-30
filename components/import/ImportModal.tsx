'use client'

import { useState } from 'react'
import * as XLSX from 'xlsx'
import { toast } from 'sonner'
import { pesanError } from '@/lib/errors'
import {
  Upload, Download, CheckCircle2,
  AlertTriangle, Beef, PawPrint, ChevronDown, ChevronUp, Info,
} from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { TOMBOL } from '@/components/ui/gaya'
import { detectAndParse } from '@/lib/importParser'
import { METODE_AMBIL } from '@/lib/statusLabels'
import type { ParseResult } from '@/lib/importParser'

interface Props {
  onClose  : () => void
  onSuccess: () => void
}

interface HasilPeriksa { sisa: number; dilewati: string[]; peringatan: string[] }

async function kirimImpor(kelompokList: ParseResult['kelompokList'], periksa: boolean) {
  const res  = await fetch('/api/import', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ kelompokList, periksa }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error)
  return data
}

/** Kotak pesan berisi daftar; yang panjang dilipat supaya pratinjau tetap terlihat. */
function KotakPesan({ nada, judul, daftar = [] }: { nada: 'gagal' | 'proses' | 'selesai'; judul: string; daftar?: string[] }) {
  return (
    <div role={nada === 'selesai' ? 'status' : 'alert'} className="rounded-xl border px-3.5 py-2.5 text-sm"
      style={{ background: `var(--${nada}-soft)`, borderColor: `var(--${nada}-line)`, color: `var(--${nada})` }}>
      <p className="font-semibold">{judul}</p>
      {daftar.length > 0 && (
        <details className="mt-1">
          <summary className="flex min-h-11 cursor-pointer items-center underline">Lihat rincian ({daftar.length})</summary>
          <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5">
            {daftar.map((d, i) => <li key={i} className="break-words">{d}</li>)}
          </ul>
        </details>
      )}
    </div>
  )
}

// ─── Warna per tipe ──────────────────────────────────────────────────────
const TC = {
  'SAPI-A': { bg: 'var(--primary-soft)',  border: 'var(--primary-line)',  color: 'var(--primary-text)' },
  'SAPI-B': { bg: 'var(--idle-soft)',  border: 'var(--idle-line)',  color: 'var(--idle)' },
  'KAMBING': { bg: 'var(--idle-soft)', border: 'var(--idle-line)',  color: 'var(--idle)' },
} as const

// ─── Download template helper (format persis Google Forms export) ─────────
function downloadTemplate() {
  const SAPI_B_NAMES = [
    'Dummy Nama Satu bin Contoh',
    'Dummy Nama Dua binti Contoh',
    'Dummy Nama Tiga bin Contoh',
    'Dummy Nama Empat binti Contoh',
    'Dummy Nama Lima bin Contoh',
    'Dummy Nama Enam binti Contoh',
    'Dummy Nama Tujuh bin Contoh',
  ].join('\n')

  const headers = [
    'Timestamp',
    'Nama pendaftar',
    'Alamat lengkap',
    'Nomor HP pendaftar',
    'ABS',
    'Nama Peng-Qurban TIPE A (1/7 sapi)',
    'Nama Peng-Qurban TIPE B (Penitipan Sapi)',
    'Nama Peng-Qurban TIPE C (Penitipan Kambing)',
    'Notes',
    'Metode Ambil',
    'Permintaan Khusus',
  ]

  const rows = [
    // SAPI-A individu biasa
    ['2026-01-01 08:00:00', 'Pendaftar A', 'Jl. Contoh No. 1 RT.01/01, Kel. Contoh, Kec. Contoh', '081100000001', '', 'Nama Peng-Qurban A bin Contoh', '', '', '', 'Diantar', 'Minta 1 kaki & buntut'],
    ['2026-01-02 09:00:00', 'Pendaftar B', 'Jl. Contoh No. 2 RT.02/01, Kel. Contoh, Kec. Contoh', '081100000002', '', 'Nama Peng-Qurban B binti Contoh', '', '', ''],
    // SAPI-A multi-nama dalam 1 sel (format angka inline)
    ['2026-01-03 10:00:00', 'Pendaftar C', 'Jl. Contoh No. 3 RT.03/01, Kel. Contoh, Kec. Contoh', '081100000003', '', '1) Nama Peng-Qurban C bin Contoh 2) Nama Peng-Qurban D binti Contoh', '', '', ''],
    // SAPI-B penitipan (7 nama dalam 1 sel, pisah Enter)
    ['2026-01-04 11:00:00', 'Pendaftar D', 'Jl. Contoh No. 4 RT.04/01, Kel. Contoh, Kec. Contoh', '081100000004', '', '', SAPI_B_NAMES, '', ''],
    // KAMBING
    ['2026-01-05 12:00:00', 'Pendaftar E', 'Jl. Contoh No. 5 RT.05/01, Kel. Contoh, Kec. Contoh', '081100000005', '', '', '', 'Nama Peng-Qurban E bin Contoh', '', 'Ambil Sendiri', ''],
    ['2026-01-06 13:00:00', 'Pendaftar F', 'Jl. Contoh No. 6 RT.06/01, Kel. Contoh, Kec. Contoh', '081100000006', '', '', '', 'Nama Peng-Qurban F binti Contoh', ''],
  ]

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows])

  ws['!cols'] = [
    { wch: 20 }, // Timestamp
    { wch: 18 }, // Nama pendaftar
    { wch: 40 }, // Alamat lengkap
    { wch: 20 }, // Nomor HP
    { wch: 8  }, // ABS
    { wch: 40 }, // TIPE A
    { wch: 40 }, // TIPE B
    { wch: 36 }, // TIPE C
    { wch: 14 }, // Notes
    { wch: 16 }, // Metode Ambil (opsional): Diantar / Ambil Sendiri / Disedekahkan
    { wch: 30 }, // Permintaan Khusus (opsional)
  ]

  if (ws['G5']) ws['G5'].s = { alignment: { wrapText: true } }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Form Responses 1')
  XLSX.writeFile(wb, 'template_pendaftaran_qurban.xlsx')
}


export default function ImportModal({ onClose, onSuccess }: Props) {
  const [parseResult,     setParseResult]     = useState<ParseResult | null>(null)
  // `untuk` memastikan hasil periksa berkas lama tidak dipakai setelah berkas diganti
  const [periksa,         setPeriksa]         = useState<{ untuk: ParseResult; hasil: HasilPeriksa | null } | null>(null)
  const [fileName,        setFileName]        = useState<string | null>(null)
  const [importing,       setImporting]       = useState(false)
  const [showAll,         setShowAll]         = useState(false)
  const [isDragging,      setIsDragging]      = useState(false)

  // ── Parse file yang dipilih ─────────────────────────────────────────
  function processFile(file: File) {
    setFileName(file.name)
    setParseResult(null)
    setShowAll(false)

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const wb   = XLSX.read(e.target?.result, { type: 'binary' })
        const ws   = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })
        const hasil = detectAndParse(rows)
        setParseResult(hasil)
        if (hasil.kelompokList.length) {
          kirimImpor(hasil.kelompokList, true)
            .then((p: HasilPeriksa) => setPeriksa({ untuk: hasil, hasil: p }))
            .catch((err) => {
              setPeriksa({ untuk: hasil, hasil: null })
              toast.error(pesanError(err, 'Duplikat belum bisa diperiksa'))
            })
        }
      } catch {
        toast.error('Gagal membaca file. Pastikan format .xlsx atau .csv yang valid.')
      }
    }
    reader.readAsBinaryString(file)
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) processFile(f)
    e.target.value = ''
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    setIsDragging(false)
    const f = e.dataTransfer.files?.[0]
    if (f) processFile(f)
  }

  // ── Import ke API ───────────────────────────────────────────────────
  async function handleImport() {
    if (!parseResult || parseResult.kelompokList.length === 0) return
    setImporting(true)
    try {
      const data = await kirimImpor(parseResult.kelompokList, false)

      toast.success(`${data.imported} kelompok berhasil diimport!${data.dilewati ? ` ${data.dilewati} jamaah yang sudah terdaftar dilewati.` : ''}`)
      if (data.errors?.length > 0) {
        data.errors.forEach((err: string) =>
          toast.warning(err, { duration: 7000 })
        )
      }

      onSuccess()
      onClose()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal import data'))
    } finally {
      setImporting(false)
    }
  }

  // ── Derived counts ──────────────────────────────────────────────────
  const total     = parseResult?.kelompokList.length ?? 0
  const cntA      = parseResult?.kelompokList.filter((k) => k.tipe === 'SAPI-A').length  ?? 0
  const cntB      = parseResult?.kelompokList.filter((k) => k.tipe === 'SAPI-B').length  ?? 0
  const cntKmb    = parseResult?.kelompokList.filter((k) => k.tipe === 'KAMBING').length ?? 0
  const hasData   = total > 0
  const jamaah    = parseResult?.kelompokList.flatMap((k) => k.jamaahList) ?? []
  const tanpaHp   = jamaah.filter((j) => !j.no_hp).length
  const tanpaAlamat = jamaah.filter((j) => !j.alamat_lengkap).length
  const kurang    = [tanpaHp && `${tanpaHp} dari ${jamaah.length} jamaah tanpa nomor HP`, tanpaAlamat && `${tanpaAlamat} dari ${jamaah.length} jamaah tanpa alamat`].filter(Boolean)
  const sudahDiperiksa = periksa?.untuk === parseResult
  const cek       = sudahDiperiksa ? periksa?.hasil : null
  const PREVIEW_N = 8
  const previewItems = showAll
    ? (parseResult?.kelompokList ?? [])
    : (parseResult?.kelompokList.slice(0, PREVIEW_N) ?? [])

  // ── Render ──────────────────────────────────────────────────────────
  return (
    <Modal judul="Import Data dari Excel / CSV" keterangan="Isi file sesuai template, lalu semua kelompok ditambahkan sekaligus" lebar="max-w-2xl" kunci onClose={onClose}
      kaki={<>
        <button type="button" onClick={onClose} className={TOMBOL.sekunder}>Batal</button>
        <button type="button" onClick={handleImport} disabled={!hasData || importing || !sudahDiperiksa || cek?.sisa === 0} className={TOMBOL.utama}>
          {importing ? 'Mengimport...' : !hasData ? 'Pilih File Dulu' : !sudahDiperiksa ? 'Memeriksa duplikat...' : cek?.sisa === 0 ? 'Semua sudah terdaftar' : `Import ${cek?.sisa ?? total} Kelompok`}
        </button>
      </>}>
      <div className="flex flex-col gap-3.5">
          {/* ── Pilih file ── */}
          <label
            htmlFor="file-impor"
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`block cursor-pointer rounded-2xl border-2 border-dashed px-5 py-7 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${isDragging || parseResult ? 'border-primary bg-primary-soft' : 'border-line-strong bg-surface-2'}`}
          >
            <input id="file-impor" type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={handleFileChange} />

            {parseResult ? (
              <>
                <CheckCircle2 size={28} color="var(--primary-text)" style={{ margin: '0 auto 10px', display: 'block' }} />
                <span className="block" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--primary-text)', margin: '0 0 3px' }}>{fileName}</span>
                <span className="block" style={{ fontSize: 11.5, color: 'var(--body)', margin: 0 }}>Klik untuk ganti file</span>
              </>
            ) : (
              <>
                <Upload size={28} color={isDragging ? 'var(--primary-text)' : 'var(--body)'} style={{ margin: '0 auto 12px', display: 'block' }} />
                <span className="block" style={{ fontSize: 13.5, fontWeight: 600, color: isDragging ? 'var(--primary-text)' : 'var(--body)', margin: '0 0 5px' }}>
                  {isDragging ? 'Lepaskan file di sini' : 'Drag & drop atau klik untuk pilih file'}
                </span>
                <span className="block" style={{ fontSize: 11.5, color: 'var(--body)', margin: 0 }}>
                  Mendukung .xlsx · .xls · .csv
                </span>
              </>
            )}
          </label>

          {/* ── Yang perlu dilihat sebelum impor ── */}
          {hasData && (kurang.length
            ? <KotakPesan nada="gagal" judul={`${kurang.join(', ')}. ${tanpaHp === jamaah.length || tanpaAlamat === jamaah.length ? 'Periksa judul kolom di file.' : 'Lengkapi di file bila datanya ada.'}`} />
            : <KotakPesan nada="selesai" judul={`Semua ${jamaah.length} jamaah punya nomor HP dan alamat.`} />)}
          {!!parseResult?.peringatan.length && <KotakPesan nada="proses" judul={`${parseResult.peringatan.length} nomor HP perlu diperiksa`} daftar={parseResult.peringatan} />}
          {!!cek?.dilewati.length && <KotakPesan nada="proses" judul={`${cek.dilewati.length} jamaah sudah terdaftar dan akan dilewati`} daftar={cek.dilewati} />}
          {!!cek?.peringatan.length && <KotakPesan nada="proses" judul={`${cek.peringatan.length} kemungkinan data ganda`} daftar={cek.peringatan} />}

          {/* ── Preview hasil parse ── */}
          {parseResult && (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden' }}>

              {/* Summary chips */}
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {[
                    { label: `${cntA} Sapi A`,     tipe: 'SAPI-A'  as const, icon: <Beef size={11} />   },
                    { label: `${cntB} Sapi B`,     tipe: 'SAPI-B'  as const, icon: <Beef size={11} />   },
                    { label: `${cntKmb} Kambing`,  tipe: 'KAMBING' as const, icon: <PawPrint size={11} /> },
                  ].map(({ label, tipe, icon }) => {
                    const tc = TC[tipe]
                    return (
                      <div key={tipe} style={{ display: 'flex', alignItems: 'center', gap: 5, background: tc.bg, border: `1px solid ${tc.border}`, color: tc.color, padding: '4px 10px', borderRadius: 8, fontSize: 12, fontWeight: 700 }}>
                        {icon} {label}
                      </div>
                    )
                  })}
                </div>
                {(parseResult.skippedRows > 0) && (
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {parseResult.skippedRows} baris dilewati
                  </span>
                )}
              </div>

              {/* Format tidak dikenali */}
              {parseResult.format === 'unknown' && (
                <div style={{ padding: '20px 16px', textAlign: 'center' }}>
                  <AlertTriangle size={24} color="var(--gagal)" style={{ margin: '0 auto 10px', display: 'block' }} />
                  <p style={{ fontSize: 13, color: 'var(--gagal)', margin: 0 }}>
                    Format tidak dikenali. Gunakan template yang tersedia atau file export Google Forms.
                  </p>
                </div>
              )}

              {/* Error list */}
              {parseResult.errors.length > 0 && (
                <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)', background: 'var(--gagal-soft)' }}>
                  {parseResult.errors.map((err, i) => (
                    <div key={i} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginBottom: i < parseResult.errors.length - 1 ? 5 : 0 }}>
                      <AlertTriangle size={12} color="var(--gagal)" style={{ flexShrink: 0, marginTop: 2 }} />
                      <span style={{ fontSize: 11, color: 'var(--gagal)', lineHeight: 1.5 }}>{err}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Daftar kelompok */}
              {total > 0 && (
                <>
                  {previewItems.map((k, i) => {
                    const tc         = TC[k.tipe]
                    const isSapi     = k.tipe !== 'KAMBING'
                    const isLast     = i === previewItems.length - 1 && (showAll || total <= PREVIEW_N)
                    return (
                      <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 16px', borderBottom: isLast ? undefined : '1px solid var(--border)' }}>
                        <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                          <span style={{ background: tc.bg, color: tc.color, border: `1px solid ${tc.border}`, padding: '2px 8px', borderRadius: 5, fontSize: 10, fontWeight: 700 }}>
                            {k.tipe}
                          </span>
                        </div>
                        {isSapi
                          ? <Beef size={13} color="var(--muted)" style={{ flexShrink: 0 }} />
                          : <PawPrint size={13} color="var(--muted)" style={{ flexShrink: 0 }} />
                        }
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <ul className="space-y-1.5">
                            {k.jamaahList.map((j, n) => (
                              <li key={n} className="grid gap-x-3 text-xs sm:grid-cols-[1fr_7.5rem_1.3fr]">
                                <span className="break-words font-semibold text-body">{j.nama_lengkap}</span>
                                <span className={j.no_hp ? 'text-muted' : 'font-semibold text-gagal'}>{j.no_hp || 'Tanpa HP'}</span>
                                <span className={`break-words ${j.alamat_lengkap ? 'text-muted' : 'font-semibold text-gagal'}`}>{j.alamat_lengkap || 'Tanpa alamat'}</span>
                                {(j.catatan_khusus || (j.metode_ambil && j.metode_ambil !== 'DIANTAR')) && (
                                  <span className="break-words font-semibold text-(--proses) sm:col-span-3">
                                    {[j.metode_ambil && METODE_AMBIL[j.metode_ambil].label, j.catatan_khusus].filter(Boolean).join(' · ')}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <span style={{ fontSize: 11, color: 'var(--muted)', flexShrink: 0, background: 'var(--surface)', padding: '2px 8px', borderRadius: 6 }}>
                          {k.jamaahList.length} orang
                        </span>
                      </div>
                    )
                  })}

                  {total > PREVIEW_N && (
                    <button
                      type="button"
                      onClick={() => setShowAll((v) => !v)}
                      style={{ width: '100%', minHeight: 44, padding: '10px 16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, borderTop: '1px solid var(--border)' }}
                    >
                      {showAll
                        ? <><ChevronUp size={13} /> Sembunyikan</>
                        : <><ChevronDown size={13} /> Lihat semua {total} kelompok</>
                      }
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── Panduan format, tidak perlu lagi setelah file terbaca ── */}
          {!parseResult && (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden' }}>

            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Info size={12} color="var(--muted)" />
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Panduan Format
                </span>
              </div>
              <button
                type="button"
                onClick={downloadTemplate}
                className={TOMBOL.sekunder}
              >
                <Download size={16} aria-hidden /> Template
              </button>
            </div>

            <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>

              {/* Tabel preview — horizontal scroll */}
              <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: 10.5, whiteSpace: 'nowrap', width: '100%' }}>
                  <thead>
                    <tr style={{ background: 'var(--surface-3)' }}>
                      {[
                        'Timestamp',
                        'Nama pendaftar',
                        'Alamat lengkap',
                        'Nomor HP pendaftar',
                        'ABS',
                        <>Nama Peng-Qurban<br/><span style={{ color: TC['SAPI-A'].color }}>TIPE A</span><br/><span style={{ fontSize: 9, color: 'var(--muted)', fontWeight: 400 }}>(Rp3,5 Juta per 1/7 sapi)</span></>,
                        <>Nama Peng-Qurban<br/><span style={{ color: TC['SAPI-B'].color }}>TIPE B</span><br/><span style={{ fontSize: 9, color: 'var(--muted)', fontWeight: 400 }}>(Penitipan Sapi)</span></>,
                        <>Nama Peng-Qurban<br/><span style={{ color: TC['KAMBING'].color }}>TIPE C</span><br/><span style={{ fontSize: 9, color: 'var(--muted)', fontWeight: 400 }}>(Penitipan Kambing)</span></>,
                        'Notes',
                      ].map((h, i) => (
                        <th key={i} style={{ padding: '7px 10px', color: 'var(--body)', fontWeight: 700, textAlign: 'left', borderRight: '1px solid var(--border)', lineHeight: 1.4, verticalAlign: 'bottom' }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {([
                      {
                        ts: '2026-01-01 08:00:00', pend: 'Pendaftar A',
                        alamat: 'Jl. Contoh No. 1 RT.01/01…', hp: '081100000001', abs: 'wa.me/…',
                        a: 'Nama Peng-Qurban A bin Contoh', b: '', c: '', notes: '',
                      },
                      {
                        ts: '2026-01-04 11:00:00', pend: 'Pendaftar D',
                        alamat: 'Jl. Contoh No. 4 RT.04/01…', hp: '081100000004', abs: 'wa.me/…',
                        a: '', b: 'Dummy Nama Satu\nDummy Nama Dua\n… (7 nama)', c: '', notes: '',
                      },
                      {
                        ts: '2026-01-03 10:00:00', pend: 'Pendaftar C',
                        alamat: 'Jl. Contoh No. 3 RT.03/01…', hp: '081100000003', abs: 'wa.me/…',
                        a: '1) Nama Peng-Qurban C 2) Nama Peng-Qurban D', b: '', c: '', notes: '',
                      },
                      {
                        ts: '2026-01-05 12:00:00', pend: 'Pendaftar E',
                        alamat: 'Jl. Contoh No. 5 RT.05/01…', hp: '081100000005', abs: 'wa.me/…',
                        a: '', b: '', c: 'Nama Peng-Qurban E bin Contoh', notes: '',
                      },
                    ] as const).map((r, i) => {
                      const isB = !!r.b
                      const isC = !!r.c
                      const isA2 = r.a.startsWith('1)')
                      return (
                        <tr key={i} style={{ background: i % 2 === 0 ? 'var(--surface)' : 'transparent', borderTop: '1px solid var(--border)' }}>
                          <td style={{ padding: '5px 10px', color: 'var(--muted)', borderRight: '1px solid var(--border)' }}>{r.ts}</td>
                          <td style={{ padding: '5px 10px', color: 'var(--body)', borderRight: '1px solid var(--border)', fontWeight: 600 }}>{r.pend}</td>
                          <td style={{ padding: '5px 10px', color: 'var(--muted)', borderRight: '1px solid var(--border)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.alamat}</td>
                          <td style={{ padding: '5px 10px', color: 'var(--muted)', borderRight: '1px solid var(--border)' }}>{r.hp}</td>
                          <td style={{ padding: '5px 10px', color: 'var(--muted)', borderRight: '1px solid var(--border)' }}>{r.abs}</td>
                          <td style={{ padding: '5px 10px', borderRight: '1px solid var(--border)', color: r.a ? (isA2 ? TC['SAPI-A'].color : 'var(--body)') : 'transparent', fontStyle: isA2 ? 'italic' : 'normal', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {r.a || '—'}
                          </td>
                          <td style={{ padding: '5px 10px', borderRight: '1px solid var(--border)', color: isB ? TC['SAPI-B'].color : 'var(--muted)', whiteSpace: 'pre-line', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {r.b || '—'}
                          </td>
                          <td style={{ padding: '5px 10px', borderRight: '1px solid var(--border)', color: isC ? TC['KAMBING'].color : 'var(--muted)' }}>
                            {r.c || '—'}
                          </td>
                          <td style={{ padding: '5px 10px', color: 'var(--muted)' }}>{r.notes || '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Keterangan per tipe */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {([
                  {
                    tipe: 'SAPI-A' as const,
                    note: 'Tiap baris = 1 orang. Jika ada beberapa nama dalam 1 sel, tulis dengan angka: "1) Nama 2) Nama". Semua individu dikumpul lalu diisi 7 orang/sapi.',
                  },
                  {
                    tipe: 'SAPI-B' as const,
                    note: 'Semua nama dalam 1 sel, pisahkan dengan Enter (Alt+Enter di Excel). Maks. 7 orang per sel — langsung jadi 1 sapi.',
                  },
                  {
                    tipe: 'KAMBING' as const,
                    note: '1 baris = 1 kambing.',
                  },
                ]).map(({ tipe, note }) => {
                  const tc = TC[tipe]
                  return (
                    <div key={tipe} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      <span style={{ background: tc.bg, color: tc.color, border: `1px solid ${tc.border}`, padding: '2px 7px', borderRadius: 5, fontSize: 10, fontWeight: 700, flexShrink: 0, marginTop: 1 }}>
                        {tipe}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.6 }}>
                        {note}
                      </span>
                    </div>
                  )
                })}
              </div>

            </div>
          </div>
          )}
      </div>
    </Modal>
  )
}
