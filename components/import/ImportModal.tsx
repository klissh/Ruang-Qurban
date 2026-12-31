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
import { labelPaket } from '@/lib/paket'
import type { Paket, PolaPaket } from '@/types'

interface Props {
  paket    : Paket[]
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

// Paket patungan memakai warna utama, sisanya netral
const nadaPaket = (p: Paket | undefined) => p?.pola_paket === 'SAPI_MASJID'
  ? { background: 'var(--primary-soft)', color: 'var(--primary-text)', border: '1px solid var(--primary-line)' }
  : { background: 'var(--idle-soft)', color: 'var(--idle)', border: '1px solid var(--idle-line)' }

const CONTOH_NAMA: Record<PolaPaket, string> = {
  SAPI_MASJID: '1) Nama Satu bin Contoh 2) Nama Dua binti Contoh',
  SAPI_TITIP: ['Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh'].map((n) => `Nama ${n} bin Contoh`).join('\n'),
  KAMBING_MASJID: 'Nama Satu bin Contoh',
  KAMBING_TITIP: 'Nama Satu bin Contoh',
}
const CARA_ISI: Record<PolaPaket, string> = {
  SAPI_MASJID: 'Satu nama per sel, atau beberapa nama dengan angka: "1) Nama 2) Nama". Semua nama dikumpulkan lalu diisi 7 orang per sapi.',
  SAPI_TITIP: 'Semua nama dalam 1 sel, pisahkan dengan Enter (Alt+Enter di Excel). Maksimal 7 orang per sel, langsung jadi 1 sapi.',
  KAMBING_MASJID: '1 sel = 1 nama = 1 kambing.',
  KAMBING_TITIP: '1 sel = 1 nama = 1 kambing.',
}

// ─── Isi template (format sama dengan ekspor Google Forms), satu kolom per paket yang ditawarkan ─────
function isiTemplate(paket: Paket[]) {
  const judul = ['Timestamp', 'Nama pendaftar', 'Alamat lengkap', 'Nomor HP pendaftar', 'ABS',
    ...paket.map((p) => `Nama Peng-Qurban TIPE ${p.kode_huruf} (${p.nama})`), 'Notes', 'Metode Ambil', 'Permintaan Khusus']
  const baris = paket.map((p, i) => {
    const n = String(i + 1).padStart(2, '0')
    return [`2026-01-${n} 08:00:00`, `Pendaftar ${p.kode_huruf}`, `Jl. Contoh No. ${i + 1} RT.01/01, Kel. Contoh, Kec. Contoh`, `0811000000${n}`, '',
      ...paket.map((x) => x === p ? CONTOH_NAMA[p.pola_paket] : ''), '', i ? '' : 'Diantar', i ? '' : 'Minta 1 kaki & buntut']
  })
  return { judul, baris }
}

function downloadTemplate(paket: Paket[]) {
  const { judul, baris } = isiTemplate(paket)
  const ws = XLSX.utils.aoa_to_sheet([judul, ...baris])
  ws['!cols'] = judul.map((j) => ({ wch: j.startsWith('Nama Peng') || j === 'Alamat lengkap' ? 40 : 20 }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Form Responses 1')
  XLSX.writeFile(wb, 'template_pendaftaran_qurban.xlsx')
}

export default function ImportModal({ paket, onClose, onSuccess }: Props) {
  const ditawarkan = paket.some((p) => p.aktif) ? paket.filter((p) => p.aktif) : paket
  const template = isiTemplate(ditawarkan)
  const paketDari = (huruf: string) => paket.find((p) => p.kode_huruf === huruf)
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
        const hasil = detectAndParse(rows, paket)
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
                  {paket.map((p) => ({ p, n: parseResult.kelompokList.filter((k) => k.tipe === p.kode_huruf).length })).filter(({ n }) => n).map(({ p, n }) => (
                    <div key={p.id} style={{ ...nadaPaket(p), display: 'flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 8, fontSize: 12, fontWeight: 700 }}>
                      {p.jenis_hewan === 'SAPI' ? <Beef size={11} /> : <PawPrint size={11} />} {n} {labelPaket(p)}
                    </div>
                  ))}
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
                    const p          = paketDari(k.tipe)
                    const isSapi     = p?.jenis_hewan === 'SAPI'
                    const isLast     = i === previewItems.length - 1 && (showAll || total <= PREVIEW_N)
                    return (
                      <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 16px', borderBottom: isLast ? undefined : '1px solid var(--border)' }}>
                        <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                          <span style={{ ...nadaPaket(p), padding: '2px 8px', borderRadius: 5, fontSize: 10, fontWeight: 700 }}>
                            {p && labelPaket(p)}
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
                onClick={() => downloadTemplate(ditawarkan)}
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
                      {template.judul.map((h) => <th key={h} style={{ padding: '7px 10px', color: 'var(--body)', fontWeight: 700, textAlign: 'left', borderRight: '1px solid var(--border)' }}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {template.baris.map((baris, i) => (
                      <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                        {baris.map((isi, k) => <td key={k} style={{ padding: '5px 10px', color: 'var(--body)', borderRight: '1px solid var(--border)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>{isi || '—'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Keterangan per tipe */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {ditawarkan.map((p) => (
                  <div key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <span style={{ ...nadaPaket(p), padding: '2px 7px', borderRadius: 5, fontSize: 10, fontWeight: 700, flexShrink: 0, marginTop: 1 }}>{labelPaket(p)}</span>
                    <span style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.6 }}>{CARA_ISI[p.pola_paket]}</span>
                  </div>
                ))}
              </div>

            </div>
          </div>
          )}
      </div>
    </Modal>
  )
}
