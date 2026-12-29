'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { STATUS_ORDER } from '@/types'
import { STATUS_CONFIG } from '@/lib/statusLabels'
// STATUS_ORDER dipakai untuk counts & grid pilihan status
import type { StatusHewan, JenisHewan } from '@/types'
import { isValidGDriveUrl, convertGDriveToPreview } from '@/lib/utils'
import { pesanError } from '@/lib/errors'
import { useWorkspace } from '@/context/WorkspaceContext'
import {
  Beef, PawPrint, Video, X, Activity,
  Clock, Flame, CheckCircle2, ChevronRight, Search,
  ClipboardList, Truck, CheckCheck, Scissors, PackageCheck, Check,
} from 'lucide-react'

interface HewanItem {
  id: string
  kode_resi: string
  jenis_hewan: JenisHewan
  status: StatusHewan
  url_dokumentasi: string | null
}

interface ModalState {
  hewan: HewanItem
  statusBaru: StatusHewan
  urlDok: string
}

interface BulkModalState {
  ids: string[]
  statusBaru: StatusHewan
}

const STATUS_ICON: Record<StatusHewan, React.ReactNode> = {
  TERDAFTAR:         <ClipboardList size={12} />,
  SAMPAI_MASJID:     <Truck size={12} />,
  MENUNGGU_SEMBELIH: <Clock size={12} />,
  SEDANG_DISEMBELIH: <Flame size={12} />,
  SUDAH_DISEMBELIH:  <CheckCheck size={12} />,
  PENCACAHAN:        <Scissors size={12} />,
  PACKING:           <PackageCheck size={12} />,
  SELESAI:           <CheckCircle2 size={12} />,
}

export default function StatusClient({ hewanList }: { hewanList: HewanItem[] }) {
  const bisaUbah = useWorkspace().permissions.status === 'full'
  const [list, setList] = useState<HewanItem[]>(hewanList)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState<'SEMUA' | 'SAPI-A' | 'SAPI-B' | JenisHewan | StatusHewan>('SEMUA')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)

  // ── Select (satuan / semua) ──
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkModal, setBulkModal] = useState<BulkModalState | null>(null)
  const [bulkLoading, setBulkLoading] = useState(false)

  // ── Counts untuk filter badges ──
  const counts: Record<string, number> = {
    SEMUA:    list.length,
    'SAPI-A': list.filter((h) => h.kode_resi.startsWith('SAPI-A')).length,
    'SAPI-B': list.filter((h) => h.kode_resi.startsWith('SAPI-B')).length,
    KAMBING:  list.filter((h) => h.jenis_hewan === 'KAMBING').length,
    ...STATUS_ORDER.reduce((acc, s) => {
      acc[s] = list.filter((h) => h.status === s).length
      return acc
    }, {} as Record<string, number>),
  }

  const filtered = list.filter((h) => {
    // Filter tipe/status
    if (filter === 'SAPI-A'  && !h.kode_resi.startsWith('SAPI-A')) return false
    if (filter === 'SAPI-B'  && !h.kode_resi.startsWith('SAPI-B')) return false
    if (filter === 'KAMBING' && h.jenis_hewan !== 'KAMBING') return false
    if (filter !== 'SEMUA' && filter !== 'SAPI-A' && filter !== 'SAPI-B' && filter !== 'KAMBING') {
      if (h.status !== filter) return false
    }
    // Search
    if (!search.trim()) return true
    const q = search.toLowerCase().trim()
    return h.kode_resi.toLowerCase().includes(q)
  })

  // Reset ke halaman 1 saat search / filter berubah
  const kunciFilter = `${filter}|${search}`
  const [kunciLama, setKunciLama] = useState(kunciFilter)
  if (kunciLama !== kunciFilter) {
    setKunciLama(kunciFilter)
    setPage(1)
  }
  const totalPages = perPage === 0 ? 1 : Math.ceil(filtered.length / perPage)
  const paginated  = perPage === 0 ? filtered : filtered.slice((page - 1) * perPage, page * perPage)

  function toggleSelect(id: string) {
    setSelected((p) => {
      const n = new Set(p)
      if (!n.delete(id)) n.add(id)
      return n
    })
  }

  const allFilteredSelected = filtered.length > 0 && filtered.every((h) => selected.has(h.id))
  const someFilteredSelected = filtered.some((h) => selected.has(h.id))

  function toggleSelectAllFiltered() {
    setSelected((p) => {
      const n = new Set(p)
      if (allFilteredSelected) {
        filtered.forEach((h) => n.delete(h.id))
      } else {
        filtered.forEach((h) => n.add(h.id))
      }
      return n
    })
  }

  function openBulkModal() {
    const ids = [...selected]
    if (ids.length === 0) return
    // Default status baru: status hewan pertama yang dipilih
    const first = list.find((h) => h.id === ids[0])
    setBulkModal({ ids, statusBaru: first?.status ?? 'TERDAFTAR' })
  }

  async function handleBulkSimpan() {
    if (!bulkModal) return
    setBulkLoading(true)
    try {
      const results = await Promise.allSettled(
        bulkModal.ids.map((id_hewan) =>
          fetch('/api/hewan', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id_hewan, status_baru: bulkModal.statusBaru }),
          }).then((res) => { if (!res.ok) throw new Error(); return id_hewan })
        )
      )

      const succeededIds = results
        .filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled')
        .map((r) => r.value)
      const failedCount = results.length - succeededIds.length

      if (succeededIds.length > 0) {
        setList((prev) =>
          prev.map((h) =>
            succeededIds.includes(h.id) ? { ...h, status: bulkModal.statusBaru } : h
          )
        )
      }

      if (failedCount === 0) {
        toast.success(`${succeededIds.length} hewan → ${STATUS_CONFIG[bulkModal.statusBaru].label}`)
      } else if (succeededIds.length > 0) {
        toast.error(`${succeededIds.length} berhasil, ${failedCount} gagal diperbarui`)
      } else {
        toast.error('Gagal memperbarui status')
      }

      setSelected(new Set())
      setBulkModal(null)
    } catch {
      toast.error('Gagal memperbarui status')
    } finally {
      setBulkLoading(false)
    }
  }

  async function handleSimpan() {
    if (!modal) return
    if (modal.urlDok && !isValidGDriveUrl(modal.urlDok)) {
      toast.error('Link Google Drive tidak valid'); return
    }

    // Tentukan apa yang dikirim untuk url_dokumentasi:
    // - Ada URL baru → kirim preview URL
    // - URL lama ada tapi dikosongkan → kirim null (hapus)
    // - Tidak ada perubahan → skip (undefined)
    let dokPayload: string | null | undefined
    if (modal.urlDok) {
      dokPayload = convertGDriveToPreview(modal.urlDok)
    } else if (modal.hewan.url_dokumentasi) {
      dokPayload = null  // hapus
    } else {
      dokPayload = undefined  // tidak berubah
    }

    setLoading(true)
    try {
      const body: Record<string, unknown> = {
        id_hewan: modal.hewan.id,
        status_baru: modal.statusBaru,
      }
      if (dokPayload !== undefined) body.url_dokumentasi = dokPayload

      const res = await fetch('/api/hewan', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error((await res.json()).error)
      setList((prev) =>
        prev.map((h) =>
          h.id === modal.hewan.id
            ? { ...h, status: modal.statusBaru, url_dokumentasi: dokPayload !== undefined ? dokPayload : h.url_dokumentasi }
            : h
        )
      )
      toast.success(`${modal.hewan.kode_resi} → ${STATUS_CONFIG[modal.statusBaru].label}`)
      setModal(null)
    } catch (e) {
      toast.error(pesanError(e, 'Gagal memperbarui status'))
    } finally {
      setLoading(false)
    }
  }

  // ── Filter groups ──
  const jenisFilters = [
    { key: 'SEMUA',   label: 'Semua',   icon: null },
    { key: 'SAPI-A',  label: 'Sapi A',  icon: <Beef size={11} /> },
    { key: 'SAPI-B',  label: 'Sapi B',  icon: <Beef size={11} /> },
    { key: 'KAMBING', label: 'Kambing', icon: <PawPrint size={11} /> },
  ]
  const statusFilters = STATUS_ORDER.map((s) => ({
    key: s,
    label: STATUS_CONFIG[s].labelShort,
    icon: STATUS_ICON[s],
    color: STATUS_CONFIG[s],
  }))

  function FilterBtn({ fkey, label, icon, activeColor, activeBg, activeBorder }:
    { fkey: string; label: string; icon: React.ReactNode; activeColor?: string; activeBg?: string; activeBorder?: string }) {
    const active = filter === fkey
    const count = (counts as Record<string, number>)[fkey] ?? 0
    return (
      <button
        onClick={() => setFilter(fkey as typeof filter)}
        style={{
          flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
          padding: '5px 11px', borderRadius: 8, fontSize: 12, fontWeight: 600,
          cursor: 'pointer', transition: 'all 0.15s',
          background: active ? (activeBg ?? 'var(--primary-soft)') : 'transparent',
          color: active ? (activeColor ?? 'var(--primary-text)') : 'var(--muted)',
          border: active ? `1px solid ${activeBorder ?? 'var(--primary-line)'}` : '1px solid var(--border)',
        }}
      >
        {icon}
        {label}
        <span style={{
          fontSize: 10, fontWeight: 700, padding: '1px 5px', borderRadius: 5,
          background: active ? (activeBg ?? 'var(--primary-soft)') : 'var(--surface-3)',
          color: active ? (activeColor ?? 'var(--primary-text)') : 'var(--muted)',
        }}>{count}</span>
      </button>
    )
  }

  return (
    <div style={{ paddingBottom: selected.size > 0 ? 80 : 0 }}>

      {/* ── Header ── */}
      <div style={{
        borderBottom: '1px solid var(--border)',
        marginBottom: 14,
      }}>
        {/* Title + stats */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <h1 style={{ fontWeight: 800, fontSize: 22, color: 'var(--heading)', margin: 0, letterSpacing: '-0.3px' }}>
              Progres Sembelih
            </h1>
            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0' }}>
              {bisaUbah ? 'Klik kartu untuk memperbarui status, atau centang untuk pilih beberapa sekaligus' : 'Mode lihat saja'}
            </p>
          </div>

          {/* Stat badges */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10 }}>
              <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>Total</span>
              <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--body)', lineHeight: 1 }}>{counts.SEMUA}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: 'var(--proses-soft)', border: '1px solid var(--proses-line)', borderRadius: 10 }}>
              <Flame size={11} color="var(--proses)" />
              <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>Proses</span>
              <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--proses)', lineHeight: 1 }}>
                {counts.SEMUA - counts.TERDAFTAR - counts.SELESAI}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: 'var(--primary-soft)', border: '1px solid var(--primary-line)', borderRadius: 10 }}>
              <CheckCircle2 size={11} color="var(--primary-text)" />
              <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>Siap Distribusi</span>
              <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--primary-text)', lineHeight: 1 }}>{counts.SELESAI}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: 'var(--idle-soft)', border: '1px solid var(--idle-line)', borderRadius: 10 }}>
              <Video size={11} color="var(--idle)" />
              <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>Dokumentasi</span>
              <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--idle)', lineHeight: 1 }}>{list.filter(h => h.url_dokumentasi).length}</span>
            </div>
          </div>
        </div>

        {/* Search bar */}
        <div style={{ position: 'relative', marginBottom: 10 }}>
          <Search size={13} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', pointerEvents: 'none' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode resi..."
            style={{
              width: '100%', boxSizing: 'border-box',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              color: 'var(--heading)',
              borderRadius: 10, padding: '9px 36px 9px 36px',
              fontSize: 13, outline: 'none',
            }}
          />
          {search && (
            <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'var(--surface)', border: 'none', borderRadius: 5, cursor: 'pointer', color: 'var(--muted)', display: 'flex', alignItems: 'center', padding: 3 }}>
              <X size={11} />
            </button>
          )}
        </div>

        {/* ── Filter bar MOBILE (sm:hidden): 2 grid simetris ─────────────── */}
        <div className="sm:hidden flex flex-col gap-2" style={{ paddingBottom: 14 }}>
          {/* Jenis: grid 2×2 — Semua, Sapi A, Sapi B, Kambing */}
          <div className="grid grid-cols-2 gap-1">
            {jenisFilters.map(({ key, label, icon }) => (
              <FilterBtn key={key} fkey={key} label={label} icon={icon} />
            ))}
          </div>
          {/* Status: grid 2 kolom — semua 8 status tampil simetris */}
          <div className="grid grid-cols-2 gap-1">
            {statusFilters.map(({ key, label, icon, color }) => (
              <FilterBtn
                key={key} fkey={key} label={label} icon={icon}
                activeColor={color.color} activeBg={color.bg} activeBorder={color.border}
              />
            ))}
          </div>
        </div>

        {/* ── Filter bar DESKTOP (hidden sm:flex): 1 baris original ───────── */}
        <div className="hidden sm:flex" style={{ gap: 5, paddingBottom: 14, overflowX: 'auto' }}>
          {jenisFilters.map(({ key, label, icon }) => (
            <FilterBtn key={key} fkey={key} label={label} icon={icon} />
          ))}
          <span style={{ width: 1, background: 'var(--border)', margin: '2px 4px', flexShrink: 0 }} />
          {statusFilters.map(({ key, label, icon, color }) => (
            <FilterBtn
              key={key} fkey={key} label={label} icon={icon}
              activeColor={color.color} activeBg={color.bg} activeBorder={color.border}
            />
          ))}
        </div>
      </div>

      {/* ── Bar pilih semua ── */}
      {bisaUbah && filtered.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <button
            onClick={toggleSelectAllFiltered}
            style={{
              display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
              background: 'transparent', border: 'none', padding: '4px 2px',
            }}
          >
            <div style={{
              width: 17, height: 17, borderRadius: 5, flexShrink: 0,
              border: `2px solid ${allFilteredSelected || someFilteredSelected ? 'var(--primary)' : 'var(--border-strong)'}`,
              background: allFilteredSelected ? 'var(--primary-solid)' : someFilteredSelected ? 'var(--primary-soft)' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {(allFilteredSelected || someFilteredSelected) && <Check size={10} color={allFilteredSelected ? 'white' : 'var(--primary-text)'} />}
            </div>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' }}>
              {allFilteredSelected ? 'Batalkan semua' : `Pilih semua (${filtered.length})`}
            </span>
          </button>
          {selected.size > 0 && (
            <span style={{ fontSize: 12, color: 'var(--primary-text)', fontWeight: 700 }}>{selected.size} dipilih</span>
          )}
        </div>
      )}

      {/* ── Grid ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" style={{ padding: '12px 0 20px', gap: 10 }}>
        {paginated.map((hewan) => {
          const sg = STATUS_CONFIG[hewan.status]
          const isSapi = hewan.jenis_hewan === 'SAPI'
          const isSel = selected.has(hewan.id)

          return (
            <button
              key={hewan.id}
              disabled={!bisaUbah}
              onClick={() => setModal({ hewan, statusBaru: hewan.status, urlDok: hewan.url_dokumentasi ?? '' })}
              style={{
                position: 'relative',
                background: isSel ? 'var(--primary-soft)' : 'var(--surface)',
                border: `1px solid ${isSel ? 'var(--primary-line)' : 'var(--border)'}`,
                borderLeft: `3px solid ${sg.dot}`,
                borderRadius: 13,
                padding: '14px 16px',
                textAlign: 'left',
                cursor: bisaUbah ? 'pointer' : 'default',
                transition: 'background 0.15s, transform 0.1s',
                display: 'flex',
                flexDirection: 'column',
                gap: 0,
              }}
            >
              {/* Checkbox — pilih satuan, tidak membuka modal */}
              {bisaUbah && <div
                onClick={(e) => { e.stopPropagation(); toggleSelect(hewan.id) }}
                style={{
                  position: 'absolute', top: 10, right: 10, zIndex: 1,
                  width: 18, height: 18, borderRadius: 5, cursor: 'pointer',
                  border: `2px solid ${isSel ? 'var(--primary)' : 'var(--border-strong)'}`,
                  background: isSel ? 'var(--primary-solid)' : 'var(--surface-2)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                {isSel && <Check size={10} color="white" />}
              </div>}

              {/* Top row: kode + jenis icon */}
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10, paddingRight: 22 }}>
                <span style={{
                  fontFamily: 'ui-monospace,monospace', fontWeight: 800, fontSize: 14.5,
                  color: 'var(--heading)', letterSpacing: 0.3, lineHeight: 1.2,
                }}>
                  {hewan.kode_resi}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: -8, marginBottom: 10 }}>
                {isSapi
                  ? <Beef size={13} color="var(--muted)" />
                  : <PawPrint size={13} color="var(--muted)" />}
                <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>
                  {isSapi ? 'Sapi' : 'Kambing'}
                </span>
              </div>

              {/* Status badge */}
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 5,
                padding: '4px 10px', borderRadius: 8,
                background: sg.bg, color: sg.color, border: `1px solid ${sg.border}`,
                fontSize: 11.5, fontWeight: 700, alignSelf: 'flex-start',
              }}>
                {STATUS_ICON[hewan.status]}
                {sg.labelShort}
              </div>

              {/* Footer row */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                {hewan.url_dokumentasi ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Video size={10} color="var(--primary-text)" />
                    <span style={{ fontSize: 10.5, color: 'var(--primary-text)', fontWeight: 500 }}>Dokumentasi</span>
                  </div>
                ) : (
                  <span />
                )}
                <ChevronRight size={13} color="var(--muted)" />
              </div>
            </button>
          )
        })}

        {filtered.length === 0 && (
          <div style={{ gridColumn: '1/-1', padding: '64px 0', textAlign: 'center' }}>
            <Activity size={32} color="var(--muted)" style={{ margin: '0 auto 12px', display: 'block' }} />
            <p style={{ fontSize: 14, color: 'var(--muted)', margin: 0 }}>
              Tidak ada hewan dengan filter ini
            </p>
          </div>
        )}
      </div>

      {/* ── Pagination ── */}
      {filtered.length > 0 && (
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between sm:flex-wrap"
          style={{ paddingTop: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--muted)', flexShrink: 0, textAlign: 'center' }}>
            {perPage === 0
              ? `Menampilkan semua ${filtered.length} hewan`
              : `Menampilkan ${Math.min((page - 1) * perPage + 1, filtered.length)}–${Math.min(page * perPage, filtered.length)} dari ${filtered.length} hewan`}
          </span>
          {perPage !== 0 && totalPages > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: page === 1 ? 'var(--muted)' : 'var(--body)', cursor: page === 1 ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>‹</button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(n => n === 1 || n === totalPages || Math.abs(n - page) <= 1)
                .reduce<(number | '…')[]>((acc, n, idx, arr) => { if (idx > 0 && (n as number) - (arr[idx - 1] as number) > 1) acc.push('…'); acc.push(n); return acc }, [])
                .map((n, i) => n === '…'
                  ? <span key={`e${i}`} style={{ width: 32, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>…</span>
                  : <button key={n} onClick={() => setPage(n as number)} style={{ width: 32, height: 32, borderRadius: 8, fontSize: 12, fontWeight: 700, border: page === n ? '1px solid var(--primary)' : '1px solid var(--border)', background: page === n ? 'var(--primary-soft)' : 'var(--surface)', color: page === n ? 'var(--primary-text)' : 'var(--muted)', cursor: 'pointer' }}>{n}</button>)}
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: page === totalPages ? 'var(--muted)' : 'var(--body)', cursor: page === totalPages ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>›</button>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <span className="hidden sm:inline" style={{ fontSize: 11, color: 'var(--muted)' }}>Tampilkan:</span>
            {[10, 20, 50, 0].map(n => (
              <button key={n} onClick={() => { setPerPage(n); setPage(1) }} style={{ padding: '4px 10px', borderRadius: 7, fontSize: 11, fontWeight: 700, border: perPage === n ? '1px solid var(--primary)' : '1px solid var(--border)', background: perPage === n ? 'var(--primary-soft)' : 'var(--surface)', color: perPage === n ? 'var(--primary-text)' : 'var(--muted)', cursor: 'pointer' }}>
                {n === 0 ? 'Semua' : n}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Floating bulk bar — muncul saat ada hewan yang diselect ── */}
      {selected.size > 0 && createPortal(
        <div style={{
          position: 'fixed', bottom: 'calc(var(--nav-bawah) + 12px)', left: '50%', transform: 'translateX(-50%)',
          zIndex: 8888,
          width: 'min(calc(100vw - 32px), 480px)',
          background: 'var(--surface)',
          border: '1px solid var(--primary-line)',
          borderRadius: 20,
          boxShadow: 'var(--shadow-modal)',
          padding: '14px 18px',
          display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--primary-text)' }}>{selected.size}</span>
            <span style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 5 }}>
              hewan dipilih
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <button
              onClick={() => setSelected(new Set())}
              style={{
                width: 42, height: 42, borderRadius: 12, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--body)',
                flexShrink: 0,
              }}>
              <X size={17} />
            </button>
            <button
              onClick={openBulkModal}
              style={{
                width: 42, height: 42, borderRadius: 12, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'var(--primary-solid)',
                border: 'none',
                color: 'white',
                flexShrink: 0,
              }}>
              <Check size={17} />
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* ── Modal Update Status (satuan) ── */}
      {modal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'var(--overlay)', backdropFilter: 'blur(10px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 24,
            width: '100%', maxWidth: 480,
            boxShadow: 'var(--shadow-modal)',
          }}>

            {/* Header */}
            <div style={{ padding: '22px 24px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {/* Left color accent */}
                <div style={{ width: 4, borderRadius: 4, background: STATUS_CONFIG[modal.hewan.status].dot, flexShrink: 0, alignSelf: 'stretch' }} />
                <div>
                  <p style={{ fontFamily: 'ui-monospace,monospace', fontWeight: 800, fontSize: 18, color: 'var(--heading)', margin: 0 }}>
                    {modal.hewan.kode_resi}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
                    {modal.hewan.jenis_hewan === 'SAPI'
                      ? <Beef size={12} color="var(--muted)" />
                      : <PawPrint size={12} color="var(--muted)" />}
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {modal.hewan.jenis_hewan === 'SAPI' ? 'Sapi' : 'Kambing'}
                    </span>
                    <span style={{ color: 'var(--muted)', margin: '0 2px' }}>·</span>
                    <span style={{ fontSize: 12, color: STATUS_CONFIG[modal.hewan.status].color, fontWeight: 600 }}>
                      {STATUS_CONFIG[modal.hewan.status].labelShort}
                    </span>
                  </div>
                </div>
              </div>
              <button onClick={() => setModal(null)} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, width: 32, height: 32, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', flexShrink: 0 }}>
                <X size={14} />
              </button>
            </div>

            {/* Status grid */}
            <div style={{ padding: '18px 24px 14px' }}>
              <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.6px', marginBottom: 10 }}>
                UBAH STATUS
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {STATUS_ORDER.map((status) => {
                  const sg = STATUS_CONFIG[status]
                  const isSelected = modal.statusBaru === status
                  const isCurrent = modal.hewan.status === status
                  return (
                    <button
                      key={status}
                      onClick={() => setModal((m) => m ? { ...m, statusBaru: status } : m)}
                      style={{
                        padding: '12px 14px', borderRadius: 11, textAlign: 'left',
                        cursor: 'pointer', transition: 'all 0.15s',
                        background: isSelected ? sg.bg : 'var(--surface)',
                        border: `1px solid ${isSelected ? sg.border : 'var(--border)'}`,
                        borderLeft: `3px solid ${isSelected ? sg.dot : 'var(--border)'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: isCurrent ? 3 : 0 }}>
                        <span style={{ color: isSelected ? sg.color : 'var(--muted)' }}>
                          {STATUS_ICON[status]}
                        </span>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: isSelected ? sg.color : 'var(--muted)' }}>
                          {sg.labelShort}
                        </span>
                      </div>
                      {isCurrent && (
                        <span style={{ fontSize: 10, color: 'var(--muted)', fontWeight: 500 }}>Status saat ini</span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Dokumentasi */}
            <div style={{ padding: '0 24px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.6px', margin: 0 }}>
                  DOKUMENTASI <span style={{ fontWeight: 400, letterSpacing: 0, textTransform: 'none', color: 'var(--muted)' }}>— opsional</span>
                </p>
                {/* Tombol hapus — muncul jika ada dokumentasi sebelumnya */}
                {modal.hewan.url_dokumentasi && (
                  <button
                    onClick={() => setModal((m) => m ? { ...m, urlDok: '' } : m)}
                    style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 8px', background: 'var(--gagal-soft)', border: '1px solid var(--gagal-line)', borderRadius: 6, color: 'var(--gagal)', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                    <X size={10} /> Hapus Dokumentasi
                  </button>
                )}
              </div>
              <input
                type="url"
                value={modal.urlDok}
                onChange={(e) => setModal((m) => m ? { ...m, urlDok: e.target.value } : m)}
                placeholder="https://drive.google.com/file/d/..."
                style={{
                  width: '100%', background: 'var(--surface)',
                  border: '1px solid var(--border)', color: 'var(--heading)',
                  borderRadius: 10, padding: '10px 14px', fontSize: 13, outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {/* Indicator: dokumentasi akan dihapus */}
              {modal.hewan.url_dokumentasi && !modal.urlDok && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 6, padding: '5px 10px', background: 'var(--gagal-soft)', border: '1px solid var(--gagal-line)', borderRadius: 7 }}>
                  <Video size={11} color="var(--gagal)" />
                  <span style={{ fontSize: 11, color: 'var(--gagal)' }}>Dokumentasi akan dihapus saat disimpan</span>
                </div>
              )}
              {modal.urlDok && !isValidGDriveUrl(modal.urlDok) && (
                <p style={{ fontSize: 11, color: 'var(--gagal)', marginTop: 5 }}>Format link tidak valid</p>
              )}
            </div>

            {/* Buttons */}
            <div style={{ padding: '4px 24px 22px', display: 'flex', gap: 10 }}>
              <button onClick={() => setModal(null)} style={{ flex: 1, padding: '12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 11, color: 'var(--muted)', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                Batal
              </button>
              <button onClick={handleSimpan} disabled={loading} style={{ flex: 2, padding: '12px', background: 'var(--primary-solid)', border: 'none', borderRadius: 11, color: 'white', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', opacity: loading ? 0.6 : 1 }}>
                {loading ? 'Menyimpan...' : 'Simpan Status'}
              </button>
            </div>
          </div>
        </div>
      , document.body)}

      {/* ── Modal Update Status (bulk) ── */}
      {bulkModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'var(--overlay)', backdropFilter: 'blur(10px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 24,
            width: '100%', maxWidth: 480,
            boxShadow: 'var(--shadow-modal)',
          }}>

            {/* Header */}
            <div style={{ padding: '22px 24px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)' }}>
              <div>
                <p style={{ fontWeight: 800, fontSize: 16, color: 'var(--heading)', margin: 0 }}>
                  Update Status Massal
                </p>
                <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0' }}>
                  {bulkModal.ids.length} hewan akan diupdate
                </p>
              </div>
              <button onClick={() => setBulkModal(null)} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, width: 32, height: 32, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', flexShrink: 0 }}>
                <X size={14} />
              </button>
            </div>

            {/* Status grid */}
            <div style={{ padding: '18px 24px 14px' }}>
              <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.6px', marginBottom: 10 }}>
                UBAH STATUS
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {STATUS_ORDER.map((status) => {
                  const sg = STATUS_CONFIG[status]
                  const isSelected = bulkModal.statusBaru === status
                  return (
                    <button
                      key={status}
                      onClick={() => setBulkModal((m) => m ? { ...m, statusBaru: status } : m)}
                      style={{
                        padding: '12px 14px', borderRadius: 11, textAlign: 'left',
                        cursor: 'pointer', transition: 'all 0.15s',
                        background: isSelected ? sg.bg : 'var(--surface)',
                        border: `1px solid ${isSelected ? sg.border : 'var(--border)'}`,
                        borderLeft: `3px solid ${isSelected ? sg.dot : 'var(--border)'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ color: isSelected ? sg.color : 'var(--muted)' }}>
                          {STATUS_ICON[status]}
                        </span>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: isSelected ? sg.color : 'var(--muted)' }}>
                          {sg.labelShort}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
              <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 12, lineHeight: 1.5 }}>
                Catatan: dokumentasi tidak diubah lewat update massal — ubah satuan lewat kartu hewan jika perlu.
              </p>
            </div>

            {/* Buttons */}
            <div style={{ padding: '4px 24px 22px', display: 'flex', gap: 10 }}>
              <button onClick={() => setBulkModal(null)} style={{ flex: 1, padding: '12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 11, color: 'var(--muted)', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                Batal
              </button>
              <button onClick={handleBulkSimpan} disabled={bulkLoading} style={{ flex: 2, padding: '12px', background: 'var(--primary-solid)', border: 'none', borderRadius: 11, color: 'white', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', opacity: bulkLoading ? 0.6 : 1 }}>
                {bulkLoading ? 'Menyimpan...' : `Simpan untuk ${bulkModal.ids.length} hewan`}
              </button>
            </div>
          </div>
        </div>
      , document.body)}
    </div>
  )
}
