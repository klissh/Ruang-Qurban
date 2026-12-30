'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { STATUS_ORDER } from '@/types'
import { STATUS_CONFIG, STATUS_ANTAR_CONFIG } from '@/lib/statusLabels'
import type { HewanLacak, JenisHewan, StatusAntar, StatusDaftar } from '@/types'
import { pesanError } from '@/lib/errors'
import { formatKodeLacak, kodeDicari } from '@/lib/kodeLacak'
import { idGoogleDrive } from '@/lib/utils'
import KartuPendaftaran from './KartuPendaftaran'
import { Search, Beef, PawPrint, Check, Video, AlertCircle, Loader2, Truck, Clock, Download, Users, Maximize2, Minimize2 } from 'lucide-react'

interface TrackingData extends HewanLacak {
  jenis_hewan: JenisHewan
  nama_workspace: string
  dari_kode_pendaftaran?: string
  daftar_hewan?: HewanLacak[] // semua hewan milik satu kode pendaftaran
  workspace_stats: {
    totalSapi: number
    totalKambing: number
    totalJamaah: number
    labelPeriode: string
  }
}

// Agregat status pengantaran satu kelompok (sapi bisa beda-beda per orang)
function computeStatusPengantaran(jamaah: TrackingData['jamaah']): { status: StatusAntar; sudah: number; total: number } {
  const total = jamaah.length
  if (total === 0) return { status: 'BELUM_DIANTAR', sudah: 0, total: 0 }
  const sudah = jamaah.filter((j) => j.status_antar === 'SUDAH_DIANTAR').length
  if (sudah === total) return { status: 'SUDAH_DIANTAR', sudah, total }
  const sedangProses = jamaah.some((j) => j.status_antar !== 'BELUM_DIANTAR')
  if (sedangProses) return { status: 'SEDANG_DIANTAR', sudah, total }
  return { status: 'BELUM_DIANTAR', sudah, total }
}

interface Palette { color: string; bg: string; border: string; dot: string }
interface StepItem {
  key: string
  label: string
  subLabel?: string
  state: 'done' | 'active' | 'upcoming'
  palette: Palette
  icon?: React.ReactNode
}

/** Hewan di workspace demo, lihat supabase/seed_demo.sql */
const KODE_CONTOH = 'DEMO-2026'

const DONE_PALETTE: Palette = STATUS_CONFIG.SELESAI
const UPCOMING_PALETTE: Palette = { color: 'var(--muted)', bg: 'var(--surface)', border: 'var(--border)', dot: 'var(--muted)' }

// Susun 12 langkah: 10 tahap proses hewan + 1 langkah Pengantaran (dinamis
// belum/sedang/sudah diantar) + 1 langkah penutup "Selesai".
// Aturan warna: sudah lewat -> selalu hijau, sedang berlangsung -> warna kategorinya,
// belum sampai -> abu-abu.
function buildSteps(result: TrackingData, statusPengantaran: { status: StatusAntar; sudah: number; total: number }): StepItem[] {
  const currentHewanStep = STATUS_CONFIG[result.status].step
  const steps: StepItem[] = STATUS_ORDER.map((status) => {
    const cfg = STATUS_CONFIG[status]
    const isSelesaiHewan = status === 'SELESAI'
    let state: StepItem['state']
    if (cfg.step < currentHewanStep) state = 'done'
    else if (cfg.step === currentHewanStep) state = isSelesaiHewan ? 'done' : 'active'
    else state = 'upcoming'
    return { key: status, label: cfg.label, state, palette: cfg }
  })

  const pengantaranReached = currentHewanStep >= STATUS_CONFIG.SELESAI.step
  const da = STATUS_ANTAR_CONFIG[statusPengantaran.status]
  const { sudah, total } = statusPengantaran
  let pengantaranState: StepItem['state'] = 'upcoming'
  let pengantaranSub: string | undefined
  if (pengantaranReached) {
    pengantaranState = statusPengantaran.status === 'SUDAH_DIANTAR' ? 'done' : 'active'
    if (statusPengantaran.status === 'SEDANG_DIANTAR') {
      // Kurirnya bisa beda-beda per orang (terutama kelompok sapi) — detail siapa
      // mengantar siapa dilihat di Daftar Pengqurban, di sini cukup progress-nya
      pengantaranSub = total > 1
        ? (sudah > 0 ? `${sudah} dari ${total} orang sudah diterima` : 'Sedang diantar ke alamat jamaah')
        : 'Sedang dalam perjalanan'
    } else if (statusPengantaran.status === 'BELUM_DIANTAR') {
      pengantaranSub = 'Menunggu diantar ke alamat Anda'
    }
  }
  steps.push({
    key: 'PENGANTARAN', label: da.label, subLabel: pengantaranSub, state: pengantaranState,
    palette: da, icon: pengantaranState === 'active'
      ? (statusPengantaran.status === 'SEDANG_DIANTAR' ? <Truck size={14} /> : <Clock size={14} />)
      : undefined,
  })

  const finalDone = pengantaranReached && statusPengantaran.status === 'SUDAH_DIANTAR'
  steps.push({
    key: 'FINAL_SELESAI', label: 'Selesai',
    subLabel: finalDone ? 'Selamat menikmati daging qurban' : undefined,
    state: finalDone ? 'done' : 'upcoming',
    palette: DONE_PALETTE,
  })

  return steps
}

const G = {
  card: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '1.125rem',
    boxShadow: 'var(--shadow-kartu)',
  } as React.CSSProperties,
}

export default function TrackingClient() {
  const searchParams = useSearchParams()
  const [kode, setKode] = useState(formatKodeLacak(searchParams.get('kode') ?? ''))
  const [loading, setLoading] = useState(false)
  const [jawaban, setJawaban] = useState<TrackingData | StatusDaftar | null>(null)
  const [pilihan, setPilihan] = useState(0) // hewan yang dibuka bila satu pendaftaran punya beberapa ekor
  const [error, setError] = useState('')
  const [activeCode, setActiveCode] = useState('')
  const [savedCodes, setSavedCodes] = useState<string[]>([])
  // Wrapper (bukan iframe langsung) yang di-fullscreen-kan, supaya tombol
  // "kecilkan" custom kita ikut tampil di atas video saat fullscreen —
  // karena elemen fullscreen di browser hanya menampilkan dirinya + turunannya.
  const videoContainerRef = useRef<HTMLDivElement>(null)
  const [isVideoFullscreen, setIsVideoFullscreen] = useState(false)

  useEffect(() => {
    function onFullscreenChange() {
      setIsVideoFullscreen(document.fullscreenElement === videoContainerRef.current)
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  const handleSearch = useCallback(async (searchKode?: string) => {
    const q = kodeDicari(searchKode ?? kode)
    if (!q) return
    setLoading(true)
    setError('')
    setJawaban(null)
    setPilihan(0)
    try {
      const res = await fetch(`/api/tracking?kode=${encodeURIComponent(q)}`)
      const json = await res.json()
      if (!res.ok) { setError(json.error ?? 'Terjadi kesalahan. Coba lagi.'); setActiveCode('') }
      else {
        setJawaban(json.data)
        setActiveCode(q)
        setSavedCodes(prev => {
          const next = [q, ...prev.filter(c => c !== q)].slice(0, 5)
          try { localStorage.setItem('rq_saved_codes', JSON.stringify(next)) } catch {}
          return next
        })
      }
    } catch (e) {
      setError(pesanError(e, 'Terjadi kesalahan. Coba lagi.'))
      setActiveCode('')
    } finally {
      setLoading(false)
    }
  }, [kode])

  useEffect(() => {
    try {
      const raw = localStorage.getItem('rq_saved_codes')
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage hanya ada di browser
      if (raw) setSavedCodes(JSON.parse(raw))
    } catch {}
  }, [])

  useEffect(() => {
    const paramKode = searchParams.get('kode')
    if (!paramKode) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pencarian awal dari ?kode=
    handleSearch(paramKode)
    // Kode tidak tertinggal di riwayat browser atau ikut tersalin bersama alamat halaman
    window.history.replaceState(null, '', '/tracking')
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-refresh diam-diam tiap 30 detik selagi ada hasil aktif, supaya
  // perubahan status pengantaran dari panitia langsung kelihatan tanpa
  // jamaah harus pencet "Cek" ulang. Berhenti selama tab tersembunyi, lalu langsung segar saat dibuka lagi.
  useEffect(() => {
    if (!activeCode) return
    const segarkan = async () => {
      if (document.visibilityState === 'hidden') return
      try {
        const res = await fetch(`/api/tracking?kode=${encodeURIComponent(activeCode)}`)
        if (res.ok) {
          const json = await res.json()
          setJawaban(json.data)
        }
      } catch {
        // diamkan — biarkan data lama tetap tampil, coba lagi 30 detik berikutnya
      }
    }
    const interval = setInterval(segarkan, 30_000)
    document.addEventListener('visibilitychange', segarkan)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', segarkan)
    }
  }, [activeCode])

  const pendaftaran = jawaban && 'mode' in jawaban ? jawaban : null
  const utama = jawaban && !('mode' in jawaban) ? jawaban : null
  const daftarHewan = utama?.daftar_hewan ?? []
  const result = utama && { ...utama, ...daftarHewan[pilihan] }
  const statusPengantaran = result ? computeStatusPengantaran(result.jamaah) : null
  const steps = result && statusPengantaran ? buildSteps(result, statusPengantaran) : []

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--canvas)',
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
        color: 'var(--heading)',
      }}
    >

      {/* Header */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 10,
        background: 'var(--surface)',
        borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ maxWidth: 780, margin: '0 auto', padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/" className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-line bg-white p-1.5">
            <Image src="/logo.png" alt="Ruang Qurban, ke halaman depan" width={44} height={44} className="h-full w-full object-contain" />
          </Link>
          <div style={{ minWidth: 0, overflow: 'hidden' }}>
            <h1 style={{ fontWeight: 800, fontSize: 15, color: 'var(--heading)', margin: 0, letterSpacing: '-0.2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Ruang Qurban
            </h1>
            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '2px 0 0' }}>Lacak hewan qurban Anda</p>
          </div>

          {/* Spacer */}
          <div style={{ flex: 1 }} />

          {/* Auth buttons */}
          <div className="tracking-auth" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <a
              href="/login"
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '0 14px', minHeight: 44, borderRadius: 10,
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--body)',
                fontSize: 13, fontWeight: 600,
                textDecoration: 'none',
                transition: 'background 0.15s',
              }}
            >
              Masuk
            </a>
            <a
              href="/register"
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '0 14px', minHeight: 44, borderRadius: 10,
                background: 'var(--primary-solid)',
                border: 'none',
                color: 'white',
                fontSize: 13, fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              Daftar
            </a>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 780, margin: '0 auto', padding: '24px 20px 48px', position: 'relative', zIndex: 1 }}>

        {/* Search card */}
        <div style={{ ...G.card, padding: 24, marginBottom: 20, maxWidth: 560, margin: '0 auto 20px' }}>
          <form onSubmit={(e) => { e.preventDefault(); handleSearch() }}>
          <label htmlFor="kode-lacak" style={{ display: 'block', fontSize: 15, lineHeight: 1.45, fontWeight: 600, color: 'var(--body)', marginBottom: 12 }}>
            Masukkan Kode Lacak dari Tanda Terima atau WhatsApp (mis. XXXX-XXXX-XXXX)
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div style={{ position: 'relative', flex: 1 }}>
              <Search size={15} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', pointerEvents: 'none' }} />
              <input
                id="kode-lacak"
                type="text"
                autoComplete="off"
                enterKeyHint="search"
                value={kode}
                onChange={(e) => setKode(formatKodeLacak(e.target.value))}
                placeholder="Ketik kode di sini"
                maxLength={60} // longgar: tempelan berisi spasi dirapikan formatKodeLacak, bukan dipotong browser
                style={{
                  width: '100%', background: 'var(--surface)',
                  border: '1px solid var(--border-strong)', color: 'var(--heading)',
                  borderRadius: 12, padding: '12px 14px 12px 44px',
                  fontSize: 16, fontFamily: 'ui-monospace,monospace',
                  letterSpacing: '0.05em', outline: 'none',
                }}
              />
            </div>
            <button
              type="submit"
              disabled={loading || !kode.trim()}
              style={{
                padding: '12px 20px', minHeight: 48, justifyContent: 'center',
                background: loading || !kode.trim()
                  ? 'var(--disabled)'
                  : 'var(--primary-solid)',
                border: 'none', borderRadius: 12, color: 'white',
                fontWeight: 700, fontSize: 16, cursor: loading || !kode.trim() ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', gap: 6,
              }}
            >
              {loading ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Search size={15} />}
              Cek
            </button>
          </div>
          </form>
          <button type="button" onClick={() => { setKode(KODE_CONTOH); handleSearch(KODE_CONTOH) }} disabled={loading}
            className="mt-1.5 inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-primary-text underline disabled:opacity-60">
            Coba kode contoh: {KODE_CONTOH}
          </button>

          {savedCodes.length > 0 && (
            <div style={{ marginTop: 16 }}>
              {/* Label */}
              <p style={{
                fontSize: 10, fontWeight: 700,
                color: 'var(--muted)',
                marginBottom: 10, letterSpacing: '1px',
                textTransform: 'uppercase',
                display: 'flex', alignItems: 'center', gap: 5,
              }}>
                <Clock size={9} style={{ opacity: 0.45 }} />
                Terakhir Dicari
              </p>
              {/* Grid: 2 kolom di mobile, 3 kolom di desktop — tiap chip sama lebar */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {savedCodes.map(code => (
                  <div
                    key={code}
                    className={code.length > 9 ? 'max-sm:col-span-2' : undefined}
                    style={{
                      display: 'flex', alignItems: 'stretch',
                      background: 'var(--primary-soft)',
                      border: '1px solid var(--primary-line)',
                      borderRadius: 10, overflow: 'hidden',
                    }}
                  >
                    {/* Tombol kode — klik langsung cek */}
                    <button
                      type="button"
                      onClick={() => { setKode(code); handleSearch(code) }}
                      style={{
                        flex: 1, minWidth: 0,
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '0 6px 0 10px', minHeight: 44,
                        background: 'none', border: 'none',
                        color: 'var(--primary-text)', fontSize: 12, fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: 'ui-monospace,monospace',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {code}
                    </button>
                    {/* Separator tipis */}
                    <div style={{ width: 1, background: 'var(--primary-soft)', margin: '7px 0' }} />
                    {/* Tombol hapus */}
                    <button
                      type="button"
                      onClick={() => setSavedCodes(prev => {
                        const next = prev.filter(c => c !== code)
                        try { localStorage.setItem('rq_saved_codes', JSON.stringify(next)) } catch {}
                        return next
                      })}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        width: 44, flexShrink: 0,
                        background: 'none', border: 'none',
                        color: 'var(--muted)',
                        fontSize: 17, lineHeight: 1,
                        cursor: 'pointer', padding: 0,
                      }}
                      aria-label={`Hapus ${code} dari riwayat`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div role="alert" style={{
              marginTop: 12, padding: '10px 14px',
              background: 'var(--gagal-soft)', border: '1px solid var(--gagal-line)',
              borderRadius: 10, fontSize: 14, color: 'var(--gagal)',
              display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <AlertCircle size={16} className="flex-shrink-0" /> {error}
            </div>
          )}
        </div>

        {pendaftaran && <KartuPendaftaran data={pendaftaran} kode={activeCode} />}

        {/* Result */}
        {result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

            {result.dari_kode_pendaftaran && (
              <section aria-label="Hasil pendaftaran" className="mx-auto w-full max-w-[560px] rounded-2xl border border-primary-line bg-primary-soft p-4 text-base text-primary-text">
                <p className="font-bold">Alhamdulillah, pendaftaran Anda sudah disetujui.</p>
                <p className="mt-1 text-sm">Kode lacak Anda <span className="whitespace-nowrap font-mono font-bold">{result.dari_kode_pendaftaran}</span>{result.kode_publik !== result.dari_kode_pendaftaran && <>. Kode hewan <span className="whitespace-nowrap font-mono font-bold">{result.kode_publik}</span></>}.</p>
                {daftarHewan.length > 1 && (
                  <div role="group" aria-label="Pilih hewan yang dilihat" className="mt-3">
                    <p className="text-sm font-semibold">Ada {daftarHewan.length} ekor. Ketuk untuk melihat masing-masing:</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {daftarHewan.map((h, i) => (
                        <button key={h.kode_publik} type="button" aria-pressed={pilihan === i} onClick={() => setPilihan(i)}
                          className={`min-h-12 cursor-pointer rounded-xl border px-3 py-2 text-left text-sm ${pilihan === i ? 'border-(--primary-solid) bg-primary-solid text-white' : 'border-line-strong bg-surface text-body'}`}>
                          <span className="block break-words font-bold">{h.jamaah.map((j) => j.nama_lengkap).join(', ') || h.kode_resi}</span>
                          <span className="font-mono">{h.kode_publik}</span> · {STATUS_CONFIG[h.status].labelShort}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Info hewan */}
            <div style={{ ...G.card, padding: 24, maxWidth: 560, margin: '0 auto', width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.8px', margin: 0 }}>Kode Hewan</p>
                  <p style={{ fontFamily: 'ui-monospace,monospace', fontWeight: 800, fontSize: 26, color: 'var(--heading)', margin: '6px 0 8px', letterSpacing: '-0.5px' }}>
                    {result.kode_resi}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {result.jenis_hewan === 'SAPI'
                      ? <Beef size={14} color="var(--muted)" />
                      : <PawPrint size={14} color="var(--muted)" />
                    }
                    <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                      {result.jenis_hewan} · {result.nama_workspace}
                    </span>
                  </div>
                </div>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', padding: '5px 12px',
                  borderRadius: 20, fontSize: 12, fontWeight: 700, flexShrink: 0,
                  background: STATUS_CONFIG[result.status].bg,
                  color: STATUS_CONFIG[result.status].color,
                  border: `1px solid ${STATUS_CONFIG[result.status].border}`,
                }}>
                  {STATUS_CONFIG[result.status].labelShort}
                </div>
              </div>
            </div>

            {/* Statistik Workspace — simetris 3 kolom */}
            {result.workspace_stats?.labelPeriode && (
              <div style={{ maxWidth: 560, margin: '0 auto', width: '100%' }}>
                {/* Header workspace */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingInline: 2 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                    {result.nama_workspace}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>
                    {result.workspace_stats.labelPeriode}
                  </span>
                </div>

                {/* 3 kartu statistik simetris */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  {[
                    {
                      label: 'Total Sapi',
                      value: result.workspace_stats.totalSapi,
                      icon: <Beef size={18} color="var(--idle)" />,
                      iconBg: 'var(--idle-soft)',
                      accent: 'var(--idle-line)',
                      color: 'var(--idle)',
                    },
                    {
                      label: 'Total Kambing',
                      value: result.workspace_stats.totalKambing,
                      icon: <PawPrint size={18} color="var(--idle)" />,
                      iconBg: 'var(--idle-soft)',
                      accent: 'var(--idle-line)',
                      color: 'var(--idle)',
                    },
                    {
                      label: 'Total Jamaah',
                      value: result.workspace_stats.totalJamaah,
                      icon: <Users size={18} color="var(--idle)" />,
                      iconBg: 'var(--idle-soft)',
                      accent: 'var(--idle-line)',
                      color: 'var(--idle)',
                    },
                  ].map((s) => (
                    <div key={s.label} style={{
                      ...G.card,
                      borderTop: `2px solid ${s.accent}`,
                      padding: '16px 14px',
                      display: 'flex', flexDirection: 'column', gap: 10,
                    }}>
                      <div style={{
                        width: 34, height: 34, borderRadius: 10,
                        background: s.iconBg,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        {s.icon}
                      </div>
                      <div>
                        <p style={{ fontSize: 26, fontWeight: 800, color: 'var(--heading)', margin: '0 0 3px', lineHeight: 1, letterSpacing: -1 }}>
                          {s.value}
                        </p>
                        <p style={{ fontSize: 11, color: 'var(--muted)', margin: 0, fontWeight: 500 }}>{s.label}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Dokumentasi video */}
            {result.url_dokumentasi && (() => {
              const driveFileId = idGoogleDrive(result.url_dokumentasi)
              // Selain berkas Drive (misalnya album Google Photos) hanya jadi tautan, tidak pernah masuk iframe
              if (!driveFileId) {
                return /^https:\/\/(drive\.google\.com|photos\.app\.goo\.gl|photos\.google\.com)\//.test(result.url_dokumentasi) && (
                  <a href={result.url_dokumentasi} target="_blank" rel="noopener noreferrer"
                    style={{ ...G.card, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, color: 'var(--primary-text)', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
                    <Video size={16} aria-hidden /> Lihat Dokumentasi
                  </a>
                )
              }
              // Gunakan /preview agar Google Drive embed tanpa Chrome UI — lebih bersih & fullscreen supported
              const embedUrl = `https://drive.google.com/file/d/${driveFileId}/preview`
              return (
                <div style={{ ...G.card }} className="p-3 sm:p-6">
                  {/* Header: judul kecil kiri + tombol Download pojok kanan */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--body)', display: 'flex', alignItems: 'center', gap: 5, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                      <Video size={11} color="var(--primary-text)" /> Dokumentasi
                    </span>
                    <a
                        href={`https://drive.google.com/file/d/${driveFileId}/view`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'flex', alignItems: 'center', gap: 5, padding: '0 12px', minHeight: 44,
                          background: 'var(--primary-soft)', border: '1px solid var(--primary-line)',
                          borderRadius: 7, color: 'var(--primary-text)', fontSize: 11, fontWeight: 700, textDecoration: 'none',
                        }}
                      >
                        <Download size={11} /> Download
                      </a>
                  </div>
                  {/* Video: mobile = 3/2 (cukup untuk controls), desktop = 16/9 */}
                  <div
                    ref={videoContainerRef}
                    className="aspect-[3/2] sm:aspect-video"
                    style={{ position: 'relative', borderRadius: isVideoFullscreen ? 0 : 10, overflow: 'hidden', background: '#000' }}
                  >
                    <iframe
                      src={embedUrl}
                      style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                      allow="autoplay; fullscreen"
                      allowFullScreen
                      title="Dokumentasi Penyembelihan"
                    />
                    {/* Tombol perbesar — hanya mobile, kontrol bawaan Google Drive bisa
                        tersembunyi/terpotong di layar sempit. Yang di-fullscreen-kan adalah
                        div pembungkus (bukan iframe langsung) supaya tombol kecilkan kita
                        ikut tampil di atas video saat fullscreen aktif. */}
                    {!isVideoFullscreen && (
                      <button
                        onClick={() => videoContainerRef.current?.requestFullscreen?.()}
                        aria-label="Perbesar video"
                        className="sm:hidden"
                        style={{
                          position: 'absolute', bottom: 8, right: 8,
                          width: 44, height: 44, borderRadius: 8,
                          background: 'var(--overlay)', border: '1px solid var(--border-strong)',
                          color: 'var(--body)', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}
                      >
                        <Maximize2 size={14} />
                      </button>
                    )}
                    {isVideoFullscreen && (
                      <button
                        onClick={() => document.exitFullscreen?.()}
                        aria-label="Kecilkan video"
                        style={{
                          position: 'absolute', top: 12, right: 12, zIndex: 10,
                          width: 44, height: 44, borderRadius: 10,
                          background: 'var(--overlay)', border: '1px solid var(--border-strong)',
                          color: 'var(--heading)', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}
                      >
                        <Minimize2 size={16} />
                      </button>
                    )}
                  </div>
                  <p className="sm:hidden" style={{ fontSize: 10.5, color: 'var(--muted)', margin: '6px 2px 0' }}>
                    Ketuk video untuk kontrol pemutar, atau tekan ikon perbesar untuk layar penuh
                  </p>
                </div>
              )
            })()}

            {/* Stepper + Jamaah — auto-fit: stack on mobile, side-by-side on desktop */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 16 }}>

              {/* Stepper */}
              <div style={{ ...G.card, padding: 24 }}>
                <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--body)', margin: '0 0 20px', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                  Status Penyembelihan
                </h3>
                {steps.map((step, idx) => {
                  const isLast = idx === steps.length - 1
                  const palette = step.state === 'done' ? DONE_PALETTE : step.state === 'active' ? step.palette : UPCOMING_PALETTE
                  const isDoneOrActive = step.state === 'done' || step.state === 'active'

                  return (
                    <div key={step.key} style={{ display: 'flex', gap: 16 }}>
                      {/* Dot + Line */}
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                        <div style={{
                          width: 32, height: 32, borderRadius: '50%',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 13, fontWeight: 700, flexShrink: 0,
                          background: isDoneOrActive ? palette.bg : 'var(--surface)',
                          border: `2px solid ${isDoneOrActive ? palette.dot : 'var(--border)'}`,
                          color: isDoneOrActive ? palette.color : 'var(--muted)',
                          boxShadow: step.state === 'active' ? `0 0 0 4px ${palette.bg}` : 'none',
                        }}>
                          {step.state === 'done' ? <Check size={14} /> : step.icon ?? (idx + 1)}
                        </div>
                        {!isLast && (
                          <div style={{
                            width: 2, flex: 1, margin: '4px 0', minHeight: 20,
                            background: step.state === 'done' ? DONE_PALETTE.dot : 'var(--surface-3)',
                          }} />
                        )}
                      </div>

                      {/* Label */}
                      <div style={{ paddingBottom: isLast ? 0 : 20 }}>
                        <p style={{
                          fontSize: 14, fontWeight: step.state === 'active' ? 700 : 500, lineHeight: '32px', margin: 0,
                          color: isDoneOrActive ? palette.color : 'var(--muted)',
                        }}>
                          {step.label}
                        </p>
                        {step.state === 'active' && (
                          <p style={{ fontSize: 11.5, color: palette.color, fontWeight: 600, margin: '2px 0 0' }}>
                            {step.subLabel ?? 'Sedang berlangsung'}
                          </p>
                        )}
                        {step.state === 'done' && (
                          <p style={{ fontSize: 11.5, color: step.subLabel ? DONE_PALETTE.color : 'var(--muted)', fontWeight: step.subLabel ? 600 : 400, margin: '2px 0 0' }}>
                            {step.subLabel ?? 'Selesai'}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Jamaah */}
              <div style={{ ...G.card, padding: 24 }}>
                <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--body)', margin: '0 0 16px', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                  Daftar Pengqurban ({result.jamaah.length} orang)
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {result.jamaah.map((j, idx) => {
                    const da = STATUS_ANTAR_CONFIG[j.status_antar]
                    return (
                      <div key={j.kode_jamaah ?? idx} style={{
                        display: 'flex', alignItems: 'flex-start', gap: 10,
                        padding: '10px 14px',
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                      }}>
                        <div style={{
                          width: 24, height: 24, borderRadius: '50%',
                          background: 'var(--primary-soft)', color: 'var(--primary-text)',
                          fontSize: 10, fontWeight: 700,
                          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1,
                        }}>
                          {idx + 1}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--heading)', margin: 0 }}>{j.nama_lengkap}</p>
                          {j.atas_nama && <p style={{ fontSize: 11.5, color: 'var(--muted)', margin: '3px 0 0' }}>({j.atas_nama})</p>}
                          {result.status === 'SELESAI' && j.status_antar === 'SEDANG_DIANTAR' && j.diantar_oleh && (
                            <p style={{ fontSize: 11, color: STATUS_ANTAR_CONFIG.SEDANG_DIANTAR.color, fontWeight: 600, margin: '3px 0 0', display: 'flex', alignItems: 'center', gap: 4 }}>
                              <Truck size={10} /> Diantar oleh: {j.diantar_oleh}
                            </p>
                          )}
                          {result.status === 'SELESAI' && j.status_antar === 'GAGAL_DIANTAR' && (
                            <div style={{ marginTop: 5, display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 6, background: 'var(--gagal-soft)', border: '1px solid var(--gagal-line)' }}>
                              <AlertCircle size={9} style={{ color: 'var(--gagal)', flexShrink: 0 }} />
                              <span style={{ fontSize: 10.5, color: 'var(--gagal)', fontWeight: 600 }}>
                                {j.keterangan_gagal ?? 'Gagal diantar'}
                              </span>
                            </div>
                          )}
                        </div>
                        {result.status === 'SELESAI' && (
                          <span style={{
                            flexShrink: 0, fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 20,
                            background: da.bg, color: da.color, border: `1px solid ${da.border}`,
                          }}>
                            {da.label}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>
              Halaman ini otomatis diperbarui setiap 30 detik
            </p>
          </div>
        )}
      </div>
    </div>
  )
}



