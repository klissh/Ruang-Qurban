'use client'

import { useState, useMemo } from 'react'
import { useParams } from 'next/navigation'
import { toast } from 'sonner'
import { STATUS_ANTAR_CONFIG } from '@/lib/statusLabels'
import type { StatusAntar, JenisHewan, Kurir } from '@/types'
import {
  Beef, PawPrint, Search, X, Truck, Clock, CheckCircle2,
  ChevronDown, ChevronUp, User, MapPin, Check, AlertTriangle,
  UserCheck, Info, PhoneOff, CloudRain,
} from 'lucide-react'
import { CustomSelect } from '@/components/ui/CustomSelect'
import ModalPortal from '@/components/ui/ModalPortal'
import { pesanError } from '@/lib/errors'
import { useWorkspace } from '@/context/WorkspaceContext'

interface HewanRef { id: string; kode_resi: string; jenis_hewan: JenisHewan; status: string }
interface JamaahItem {
  id: string; nama_lengkap: string; atas_nama: string | null
  no_hp: string | null; alamat_lengkap: string | null
  kode_jamaah: string | null; status_antar: StatusAntar
  waktu_antar: string | null; diantar_oleh: string | null
  keterangan_gagal: string | null
  id_hewan: string | null; hewan: HewanRef | HewanRef[] | null
}
function getHewan(j: JamaahItem): HewanRef | null {
  if (!j.hewan) return null
  return Array.isArray(j.hewan) ? (j.hewan[0] ?? null) : j.hewan
}

const G = {
  card: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 14,
  } as React.CSSProperties,
  input: {
    width: '100%', background: 'var(--surface)',
    border: '1px solid var(--border)', color: 'var(--heading)',
    borderRadius: 10, padding: '10px 14px', fontSize: 13.5, outline: 'none',
  } as React.CSSProperties,
}

const STATUS_ORDER: StatusAntar[] = ['BELUM_DIANTAR', 'SEDANG_DIANTAR', 'GAGAL_DIANTAR', 'SUDAH_DIANTAR']

const KETERANGAN_OPTS = [
  { value: 'Tidak ada orang / ditelpon tidak diangkat', Icon: PhoneOff  },
  { value: 'Alamat belum ketemu',                       Icon: MapPin    },
  { value: 'Kendala Kendaraan Kurir',                   Icon: Truck     },
  { value: 'Kondisi Cuaca Buruk',                       Icon: CloudRain },
]

interface Props {
  jamaahList: JamaahItem[]
  kurirList: Kurir[]
  isSuperAdmin: boolean
}

export default function PengantaranClient({ jamaahList, kurirList: initialKurirList, isSuperAdmin }: Props) {
  const params = useParams()
  const slug   = typeof params?.slug === 'string' ? params.slug : ''
  const bisaUbah = useWorkspace().permissions.pengantaran === 'full'
  const [list, setList]           = useState<JamaahItem[]>(jamaahList)
  const [kurirList, setKurirList] = useState<Kurir[]>(initialKurirList)
  const [search, setSearch]       = useState('')
  const [filter, setFilter]       = useState<'SEMUA' | StatusAntar>('SEMUA')
  const [page, setPage]           = useState(1)
  const [perPage, setPerPage]     = useState(10)
  const [selected, setSelected]   = useState<Set<string>>(new Set())
  // Mulai semua COLLAPSED (set kosong = tidak ada yang expanded)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [loading, setLoading]     = useState(false)

  // Modal update status
  const [modal, setModal] = useState<{
    ids: string[]
    statusAntar: StatusAntar
    kurirId: string
    keterangan: string
    keteranganOpen: boolean
  } | null>(null)

  const counts = {
    SEMUA:          list.length,
    BELUM_DIANTAR:  list.filter((j) => j.status_antar === 'BELUM_DIANTAR').length,
    SEDANG_DIANTAR: list.filter((j) => j.status_antar === 'SEDANG_DIANTAR').length,
    SUDAH_DIANTAR:  list.filter((j) => j.status_antar === 'SUDAH_DIANTAR').length,
    GAGAL_DIANTAR:  list.filter((j) => j.status_antar === 'GAGAL_DIANTAR').length,
  }

  const filtered = list.filter((j) => {
    if (filter !== 'SEMUA' && j.status_antar !== filter) return false
    if (!search.trim()) return true
    const q = search.toLowerCase().trim()
    const h = getHewan(j)
    return (
      j.nama_lengkap.toLowerCase().includes(q) ||
      (j.kode_jamaah ?? '').toLowerCase().includes(q) ||
      (h?.kode_resi ?? '').toLowerCase().includes(q)
    )
  })

  const groups = useMemo(() => {
    const map = new Map<string, { hewan: HewanRef | null; items: JamaahItem[] }>()
    for (const j of filtered) {
      const h = getHewan(j)
      const key = h?.id ?? j.id_hewan ?? 'lainnya'
      if (!map.has(key)) map.set(key, { hewan: h, items: [] })
      map.get(key)!.items.push(j)
    }
    return Array.from(map.values()).sort((a, b) =>
      (a.hewan?.kode_resi ?? '').localeCompare(b.hewan?.kode_resi ?? ''))
  }, [filtered])

  // Reset ke halaman 1 saat search / filter berubah
  const kunciFilter = `${filter}|${search}`
  const [kunciLama, setKunciLama] = useState(kunciFilter)
  if (kunciLama !== kunciFilter) {
    setKunciLama(kunciFilter)
    setPage(1)
  }
  const totalPages      = perPage === 0 ? 1 : Math.ceil(groups.length / perPage)
  const paginatedGroups = perPage === 0 ? groups : groups.slice((page - 1) * perPage, page * perPage)

  function toggleSelect(id: string) {
    setSelected((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n })
  }
  function toggleExpand(key: string) {
    setExpanded((p) => { const n = new Set(p); if (!n.delete(key)) n.add(key); return n })
  }
  function toggleGroupSelect(items: JamaahItem[]) {
    const ids = items.map((i) => i.id)
    const allSel = ids.every((id) => selected.has(id))
    setSelected((p) => {
      const n = new Set(p)
      ids.forEach((id) => { if (allSel) n.delete(id); else n.add(id) })
      return n
    })
  }

  function openModal(ids: string[], currentStatus: StatusAntar) {
    // Pre-fill kurir dari diantar_oleh existing — kalau semua yang dipilih punya kurir yang sama
    const selectedItems = list.filter((j) => ids.includes(j.id))
    const uniqueDiantar = [...new Set(selectedItems.map((j) => j.diantar_oleh).filter((v): v is string => !!v))]

    let kurirId = ''
    if (uniqueDiantar.length === 1) {
      const match = kurirList.find((k) => k.nama === uniqueDiantar[0])
      if (match) kurirId = match.id
    }

    // Pre-fill keterangan_gagal jika semua yang dipilih punya keterangan yang sama
    const uniqueKet = [...new Set(selectedItems.map((j) => j.keterangan_gagal).filter((v): v is string => !!v))]
    const keterangan = uniqueKet.length === 1 ? uniqueKet[0] : ''

    setModal({ ids, statusAntar: currentStatus, kurirId, keterangan, keteranganOpen: false })
  }

  function resolveDiantarOleh(m: NonNullable<typeof modal>): string {
    return kurirList.find((k) => k.id === m.kurirId)?.nama ?? ''
  }

  async function applyStatus() {
    if (!modal) return
    const diantarOleh = resolveDiantarOleh(modal)
    setLoading(true)
    try {
      const res = await fetch('/api/pengantaran', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: modal.ids, status_antar: modal.statusAntar, diantar_oleh: diantarOleh || null, keterangan_gagal: modal.statusAntar === 'GAGAL_DIANTAR' ? (modal.keterangan || null) : null }),
      })
      const hasil = await res.json()
      if (!res.ok) throw new Error(hasil.error)
      if (hasil.updated.length !== modal.ids.length) throw new Error('Sebagian data tidak bisa diubah. Muat ulang halaman.')
      const now = new Date().toISOString()
      setList((prev) => prev.map((j) =>
        modal.ids.includes(j.id)
          ? { ...j, status_antar: modal.statusAntar, waktu_antar: modal.statusAntar === 'BELUM_DIANTAR' ? null : now, diantar_oleh: diantarOleh || null, keterangan_gagal: modal.statusAntar === 'GAGAL_DIANTAR' ? (modal.keterangan || null) : null }
          : j
      ))
      setSelected(new Set())
      setModal(null)
      toast.success(`${modal.ids.length} jamaah → ${STATUS_ANTAR_CONFIG[modal.statusAntar].label}`)
    } catch (e) { toast.error(pesanError(e, 'Gagal memperbarui status')) }
    finally { setLoading(false) }
  }

  const overlayStyle: React.CSSProperties = {
    position: 'fixed', inset: 0, background: 'var(--overlay)',
    backdropFilter: 'blur(10px)', zIndex: 9999,
    display: 'flex', overflowY: 'auto', padding: '24px 16px',
  }

  const filterTabs = [
    { key: 'SEMUA' as const,          label: 'Semua',         count: counts.SEMUA },
    { key: 'BELUM_DIANTAR' as const,  label: 'Belum Diantar', count: counts.BELUM_DIANTAR },
    { key: 'SEDANG_DIANTAR' as const, label: 'Sedang Diantar',count: counts.SEDANG_DIANTAR },
    { key: 'SUDAH_DIANTAR' as const,  label: 'Sudah Diterima', count: counts.SUDAH_DIANTAR },
    { key: 'GAGAL_DIANTAR' as const,  label: 'Gagal Diantar', count: counts.GAGAL_DIANTAR },
  ]

  return (
    <div className="animate-slide-up">

      {/* ── Header ────────────────────────────────────────────────────── */}
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--heading)', letterSpacing: '-0.5px', margin: 0 }}>
            Pengantaran
          </h1>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6, margin: '6px 0 0' }}>
            Monitoring pengantaran per-jamaah · hanya hewan berstatus Siap Distribusi yang muncul
          </p>
        </div>
        {/* Stats chips */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'Total', val: counts.SEMUA, color: 'var(--body)' },
            { label: 'Belum', val: counts.BELUM_DIANTAR, color: 'var(--idle)' },
            { label: 'Diantar', val: counts.SEDANG_DIANTAR, color: 'var(--proses)' },
            { label: 'Sudah', val: counts.SUDAH_DIANTAR, color: 'var(--primary-text)' },
            ...(counts.GAGAL_DIANTAR > 0 ? [{ label: 'Gagal', val: counts.GAGAL_DIANTAR, color: 'var(--gagal)' }] : []),
          ].map(({ label, val, color }) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 11px', borderRadius: 20, background: 'var(--surface)', border: '1px solid var(--border)' }}>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</span>
              <span style={{ fontSize: 12, fontWeight: 800, color }}>{val}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Floating bulk bar — muncul saat ada jamaah yang diselect ── */}
      {selected.size > 0 && (
        <ModalPortal>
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
            {/* Kiri: jumlah dipilih */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--primary-text)' }}>{selected.size}</span>
              <span style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 5 }}>
                {selected.size === 1 ? 'pengurban dipilih' : 'pengurban dipilih'}
              </span>
            </div>
            {/* Kanan: 2 tombol simetris */}
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              {/* Tombol X — batal pilih */}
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
              {/* Tombol ✓ — lanjut ke modal update status */}
              <button
                onClick={() => {
                  const firstId = [...selected][0]
                  const firstItem = list.find((j) => j.id === firstId)
                  openModal([...selected], firstItem?.status_antar ?? 'BELUM_DIANTAR')
                }}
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
          </div>
        </ModalPortal>
      )}

      {/* Filter pills — 2-col grid mobile, flex wrap desktop */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 mb-3">
        {filterTabs.map((t) => {
          const active = filter === t.key
          const nada = t.key === 'SEMUA' ? null : STATUS_ANTAR_CONFIG[t.key]
          return (
            <button key={t.key} onClick={() => setFilter(t.key)}
              style={{ padding: '7px 14px', borderRadius: 20, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', textAlign: 'center',
                border: `1px solid ${active ? nada?.border ?? 'var(--primary-line)' : 'var(--border)'}`,
                background: active ? nada?.bg ?? 'var(--primary-soft)' : 'var(--surface)',
                color: active ? nada?.color ?? 'var(--primary-text)' : 'var(--muted)' }}>
              {t.label} <span>({t.count})</span>
            </button>
          )
        })}
      </div>

      {/* Search + per-page */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', pointerEvents: 'none' }} />
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, kode jamaah, atau nomor hewan..."
            style={{ ...G.input, paddingLeft: 36 }} />
        </div>
      </div>


      {/* ── Info banner: arahkan ke Pengaturan untuk kelola kurir ── */}
      {isSuperAdmin && (
        <div style={{
          marginBottom: 14, padding: '12px 16px', borderRadius: 12,
          background: 'var(--idle-soft)', border: '1px solid var(--idle-line)',
        }}>
          <div className="flex items-start gap-3">
            <Info size={15} style={{ color: 'var(--idle)', flexShrink: 0, marginTop: 2 }} />
            <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: 0, flex: 1, lineHeight: 1.6 }}>
              Untuk menambah atau mengubah daftar kurir, buka{' '}
              <strong style={{ color: 'var(--body)' }}>Pengaturan → Manajemen Kurir</strong>
            </p>
          </div>
          <button
            onClick={() => window.location.href = `/w/${slug}/pengaturan`}
            className="mt-2 w-full sm:w-auto sm:mt-0"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
              padding: '7px 14px', borderRadius: 8, marginTop: 10,
              background: 'var(--idle-soft)', border: '1px solid var(--idle-line)',
              color: 'var(--idle)', fontSize: 12, fontWeight: 700, cursor: 'pointer', width: '100%',
            }}
          >
            Buka Pengaturan →
          </button>
        </div>
      )}

      {/* Groups */}
      {paginatedGroups.length === 0 && (
        <div style={{ ...G.card, padding: '48px 0', textAlign: 'center' }}>
          <p style={{ fontSize: 14, color: 'var(--muted)', margin: 0 }}>Tidak ada data</p>
        </div>
      )}

      {paginatedGroups.map((group) => {
        const h = group.hewan
        const groupKey = h?.id ?? 'lainnya'
        const isCollapsed = !expanded.has(groupKey)
        const allSel = group.items.every((i) => selected.has(i.id))
        const someSel = group.items.some((i) => selected.has(i.id))
        const isSapi = h?.jenis_hewan === 'SAPI'

        return (
          <div key={groupKey} style={{ ...G.card, marginBottom: 10 }}>
            {/* Group header */}
            <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', borderBottom: isCollapsed ? 'none' : '1px solid var(--border)' }}
              onClick={() => toggleExpand(groupKey)}>
              {/* Checkbox grup */}
              {bisaUbah && <div onClick={(e) => { e.stopPropagation(); toggleGroupSelect(group.items) }}
                style={{ width: 18, height: 18, borderRadius: 5, border: `2px solid ${allSel ? 'var(--primary)' : someSel ? 'var(--primary)' : 'var(--border-strong)'}`, background: allSel ? 'var(--primary-solid)' : someSel ? 'var(--primary-soft)' : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                {(allSel || someSel) && <Check size={10} color={allSel ? 'white' : 'var(--primary-text)'} />}
              </div>}
              {/* Icon hewan */}
              {isSapi
                ? <Beef size={15} style={{ color: 'var(--idle)', flexShrink: 0 }} />
                : <PawPrint size={15} style={{ color: 'var(--idle)', flexShrink: 0 }} />}
              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--heading)', flex: 1 }}>
                {h?.kode_resi ?? 'Tidak dikelompokkan'}
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>({group.items.length} orang)</span>
              {/* Dot status indicators — tampil saat collapsed */}
              {isCollapsed && (
                <div style={{ display: 'flex', gap: 4 }}>
                  {group.items.map((j) => {
                    const col = STATUS_ANTAR_CONFIG[j.status_antar].dot
                    return <div key={j.id} style={{ width: 8, height: 8, borderRadius: '50%', background: col, flexShrink: 0 }} />
                  })}
                </div>
              )}
              {isCollapsed
                ? <ChevronDown size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} />
                : <ChevronUp   size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} />}
            </div>

            {/* Jamaah rows */}
            {!isCollapsed && group.items.map((j, idx) => {
              const cfg   = STATUS_ANTAR_CONFIG[j.status_antar]
              const isSel = selected.has(j.id)
              return (
                <div key={j.id}
                  onClick={bisaUbah ? () => openModal([j.id], j.status_antar) : undefined}
                  style={{ padding: '12px 16px', borderBottom: idx < group.items.length - 1 ? '1px solid var(--border)' : 'none', background: isSel ? 'var(--primary-soft)' : 'transparent', display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                  {/* Checkbox */}
                  {bisaUbah && <div onClick={(e) => { e.stopPropagation(); toggleSelect(j.id) }}
                    style={{ width: 16, height: 16, borderRadius: 4, border: `2px solid ${isSel ? 'var(--primary)' : 'var(--border-strong)'}`, background: isSel ? 'var(--primary-solid)' : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 3 }}>
                    {isSel && <Check size={9} color="white" />}
                  </div>}
                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--heading)' }}>{j.nama_lengkap}</span>
                      {j.atas_nama && <span style={{ fontSize: 11, color: 'var(--muted)' }}>a.n. {j.atas_nama}</span>}
                      {j.kode_jamaah && (
                        <span style={{ fontSize: 10.5, padding: '1px 7px', borderRadius: 12, background: 'var(--surface)', color: 'var(--muted)', fontWeight: 600 }}>
                          {j.kode_jamaah}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 12, marginTop: 5, flexWrap: 'wrap' }}>
                      {j.alamat_lengkap && (
                        <span style={{ fontSize: 11, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <MapPin size={10} /> {j.alamat_lengkap}
                        </span>
                      )}
                      {j.diantar_oleh && (
                        <span style={{ fontSize: 11, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <UserCheck size={10} /> {j.diantar_oleh}
                        </span>
                      )}
                      {j.waktu_antar && j.status_antar !== 'BELUM_DIANTAR' && (
                        <span style={{ fontSize: 11, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Clock size={10} />
                          {new Date(j.waktu_antar).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                    {j.status_antar === 'GAGAL_DIANTAR' && (
                      <div style={{ marginTop: 6, padding: '5px 10px', borderRadius: 8, background: 'var(--gagal-soft)', border: '1px solid var(--gagal-line)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle size={11} style={{ color: 'var(--gagal)', flexShrink: 0 }} />
                        <span style={{ fontSize: 11, color: 'var(--gagal)' }}>{j.keterangan_gagal ?? 'Gagal diantar — dikembalikan ke masjid'}</span>
                      </div>
                    )}
                  </div>
                  {/* Tombol status — klik buka modal */}
                  <button disabled={!bisaUbah} onClick={(e) => { e.stopPropagation(); openModal([j.id], j.status_antar) }}
                    style={{ flexShrink: 0, padding: '5px 12px', borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: 'pointer', border: `1px solid ${cfg.border}`, background: cfg.bg, color: cfg.color, whiteSpace: 'nowrap' }}>
                    {cfg.label}
                  </button>
                </div>
              )
            })}
          </div>
        )
      })}

      {/* Pagination */}
      <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
          Menampilkan {Math.min((page - 1) * (perPage || groups.length) + 1, groups.length)}–{Math.min(page * (perPage || groups.length), groups.length)} dari {groups.length} kelompok
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>Tampilkan:</span>
          {[5, 10, 20, 0].map((n) => (
            <button key={n} onClick={() => { setPerPage(n); setPage(1) }}
              style={{ padding: '4px 10px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: perPage === n ? '1px solid var(--primary)' : '1px solid var(--border)', background: perPage === n ? 'var(--primary-soft)' : 'var(--surface)', color: perPage === n ? 'var(--primary-text)' : 'var(--muted)' }}>
              {n === 0 ? 'Semua' : n}
            </button>
          ))}
          {totalPages > 1 && (
            <>
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
                style={{ padding: '4px 10px', borderRadius: 8, fontSize: 12, cursor: page === 1 ? 'not-allowed' : 'pointer', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--muted)', opacity: page === 1 ? 0.4 : 1 }}>←</button>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{page}/{totalPages}</span>
              <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                style={{ padding: '4px 10px', borderRadius: 8, fontSize: 12, cursor: page === totalPages ? 'not-allowed' : 'pointer', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--muted)', opacity: page === totalPages ? 0.4 : 1 }}>→</button>
            </>
          )}
        </div>
      </div>

      {/* ══ MODAL: Update Status Pengantaran ════════════════════════════════ */}
      {modal && (
        <ModalPortal>
          <div onClick={(e) => { if (e.target === e.currentTarget) setModal(null) }} style={overlayStyle}>
            <div style={{ margin: 'auto', width: '100%', maxWidth: 420, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 24, boxShadow: 'var(--shadow-modal)' }}>
              {/* Header */}
              <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--heading)', margin: 0 }}>Update Status Pengantaran</h2>
                  <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0' }}>{modal.ids.length} jamaah akan diupdate</p>
                </div>
                <button onClick={() => setModal(null)} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, width: 32, height: 32, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>
                  <X size={14} />
                </button>
              </div>

              <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Status pilihan — radio style */}
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.8px', textTransform: 'uppercase', marginBottom: 10 }}>Status Antar</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {STATUS_ORDER.map((s) => {
                      const cfg    = STATUS_ANTAR_CONFIG[s]
                      const active = modal.statusAntar === s
                      return (
                        <button key={s}
                          onClick={() => setModal({ ...modal, statusAntar: s, keterangan: s !== 'GAGAL_DIANTAR' ? '' : modal.keterangan, keteranganOpen: false })}
                          style={{
                            padding: '11px 14px', borderRadius: 11, cursor: 'pointer', textAlign: 'left',
                            display: 'flex', alignItems: 'center', gap: 10,
                            border: active ? `1px solid ${cfg.border}` : '1px solid var(--border)',
                            background: active ? cfg.bg : 'var(--surface-3)',
                            transition: 'all 0.12s',
                          }}>
                          <span style={{
                            width: 10, height: 10, borderRadius: '50%', flexShrink: 0,
                            background: active ? cfg.dot : 'var(--surface-3)',
                            transition: 'all 0.12s',
                          }} />
                          <span style={{ flex: 1, fontSize: 13.5, fontWeight: active ? 700 : 400, color: active ? cfg.color : 'var(--muted)' }}>
                            {cfg.label}
                          </span>
                          {active && <Check size={13} style={{ flexShrink: 0, color: cfg.color }} />}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Diantar oleh — dropdown kurir saja */}
                {modal.statusAntar !== 'BELUM_DIANTAR' && (
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.8px', textTransform: 'uppercase', marginBottom: 8 }}>
                      Diantar Oleh <span style={{ fontWeight: 400, textTransform: 'none' }}>— opsional</span>
                    </label>
                    <CustomSelect
                      value={modal.kurirId}
                      onChange={(v) => setModal({ ...modal, kurirId: v })}
                      options={[
                        { value: '', label: '— Tidak dipilih —' },
                        ...kurirList.map((k) => ({ value: k.id, label: k.nama + (k.no_hp ? ` (${k.no_hp})` : '') })),
                      ]}
                    />
                  </div>
                )}
              </div>

              {/* Keterangan gagal — dropdown, hanya muncul saat GAGAL_DIANTAR */}
              {modal.statusAntar === 'GAGAL_DIANTAR' && (
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.8px', textTransform: 'uppercase', marginBottom: 8 }}>
                    Alasan Gagal <span style={{ fontWeight: 400, textTransform: 'none' }}>— opsional</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    {/* Trigger */}
                    <button
                      onClick={() => setModal({ ...modal, keteranganOpen: !modal.keteranganOpen })}
                      style={{
                        width: '100%', padding: '11px 14px', borderRadius: 11, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                        border: modal.keterangan ? '1px solid var(--gagal-line)' : '1px solid var(--border)',
                        background: modal.keterangan ? 'var(--gagal-soft)' : 'var(--surface)',
                        transition: 'border-color 0.15s',
                      }}>
                      {(() => {
                        const sel = KETERANGAN_OPTS.find((o) => o.value === modal.keterangan)
                        return sel ? (
                          <>
                            <sel.Icon size={14} style={{ flexShrink: 0, color: 'var(--gagal)' }} />
                            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--gagal)', flex: 1 }}>{sel.value}</span>
                          </>
                        ) : (
                          <span style={{ fontSize: 13, color: 'var(--muted)', flex: 1 }}>— Pilih alasan —</span>
                        )
                      })()}
                      {modal.keteranganOpen
                        ? <ChevronUp  size={14} style={{ flexShrink: 0, color: 'var(--muted)' }} />
                        : <ChevronDown size={14} style={{ flexShrink: 0, color: 'var(--muted)' }} />}
                    </button>

                    {/* Options list */}
                    {modal.keteranganOpen && (
                      <div style={{
                        position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 30,
                        background: 'var(--surface)',
                        border: '1px solid var(--border)', borderRadius: 12,
                        overflow: 'hidden', boxShadow: 'var(--shadow-modal)',
                      }}>
                        {KETERANGAN_OPTS.map(({ value, Icon }, idx) => {
                          const active = modal.keterangan === value
                          return (
                            <button key={value}
                              onClick={() => setModal({ ...modal, keterangan: active ? '' : value, keteranganOpen: false })}
                              style={{
                                width: '100%', padding: '12px 14px', cursor: 'pointer',
                                display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                                background: active ? 'var(--gagal-soft)' : 'transparent',
                                borderBottom: idx < KETERANGAN_OPTS.length - 1 ? '1px solid var(--border)' : 'none',
                                border: 'none',
                              }}>
                              <Icon size={14} style={{ flexShrink: 0, color: active ? 'var(--gagal)' : 'var(--muted)' }} />
                              <span style={{ fontSize: 13, fontWeight: active ? 700 : 400, color: active ? 'var(--gagal)' : 'var(--body)', flex: 1 }}>{value}</span>
                              {active && <Check size={12} style={{ flexShrink: 0, color: 'var(--gagal)' }} />}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Footer */}
              <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border)', display: 'flex', gap: 10 }}>
                <button onClick={() => setModal(null)} style={{ flex: 1, padding: 11, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--body)', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                  Batal
                </button>
                <button onClick={applyStatus} disabled={loading}
                  style={{ flex: 2, padding: 11, borderRadius: 12, color: 'white', fontSize: 13.5, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', border: 'none', opacity: loading ? 0.6 : 1, background: 'var(--primary-solid)' }}>
                  {loading ? 'Menyimpan…' : 'Simpan'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

    </div>
  )
}

