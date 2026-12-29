'use client'

import { useState } from 'react'
import { STATUS_ORDER } from '@/types'
import type { StatusHewan } from '@/types'
import { STATUS_CONFIG } from '@/lib/statusLabels'
import { useDiBrowser } from '@/lib/useDiBrowser'
import { CustomSelect } from '@/components/ui/CustomSelect'
import { KotakCari, Paginasi } from '@/components/ui/kontrol'
import { JUDUL, KARTU } from '@/components/ui/gaya'

export interface LogRow {
  id: string
  nama_user: string | null
  status_lama: StatusHewan | null
  status_baru: StatusHewan
  created_at: string
  hewan: { kode_resi: string; jenis_hewan: string } | null
}

const pelaku = (l: LogRow) => l.nama_user ?? 'Sistem'

export default function LogClient({ logs }: { logs: LogRow[] }) {
  const diBrowser = useDiBrowser()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('SEMUA')
  const [petugas, setPetugas] = useState('SEMUA')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)

  const kunciFilter = `${search}|${status}|${petugas}`
  const [kunciLama, setKunciLama] = useState(kunciFilter)
  if (kunciLama !== kunciFilter) {
    setKunciLama(kunciFilter)
    setPage(1)
  }

  const q = search.toLowerCase().trim()
  const filtered = logs.filter((l) =>
    (status === 'SEMUA' || l.status_baru === status)
    && (petugas === 'SEMUA' || pelaku(l) === petugas)
    && (!q || l.hewan?.kode_resi.toLowerCase().includes(q) || pelaku(l).toLowerCase().includes(q)))
  const tampil = perPage === 0 ? filtered : filtered.slice((page - 1) * perPage, page * perPage)

  return (
    <div className="animate-slide-up space-y-3">
      <div>
        <h1 className={JUDUL}>Log Aktivitas</h1>
        <p className="mt-0.5 text-sm text-muted">{logs.length} aktivitas terakhir</p>
      </div>

      <div className="flex flex-col gap-2 lg:flex-row">
        <KotakCari label="Cari kode resi atau petugas" nilai={search} onUbah={setSearch} />
        <div className="grid grid-cols-2 gap-2 lg:w-96">
          <CustomSelect label="Status" value={status} onChange={setStatus}
            options={[{ value: 'SEMUA', label: 'Semua Status' }, ...STATUS_ORDER.map((s) => ({ value: s, label: STATUS_CONFIG[s].labelShort }))]} />
          <CustomSelect label="Petugas" value={petugas} onChange={setPetugas}
            options={[{ value: 'SEMUA', label: 'Semua Petugas' }, ...[...new Set(logs.map(pelaku))].sort().map((n) => ({ value: n, label: n }))]} />
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className={`${KARTU} px-4 py-10 text-center text-sm text-muted`}>
          {logs.length === 0 ? 'Belum ada aktivitas yang tercatat' : 'Tidak ada aktivitas yang cocok dengan filter ini.'}
        </p>
      ) : (
        <ol className={`${KARTU} px-4 py-1.5`}>
          {tampil.map((l) => {
            const baru = STATUS_CONFIG[l.status_baru]
            return (
              <li key={l.id} className="group relative flex gap-3 py-2">
                <span aria-hidden className="absolute bottom-0 left-[4.5px] top-0 w-px bg-line group-first:top-4 group-last:bottom-auto group-last:h-4" />
                <span aria-hidden className="relative mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full ring-2 ring-surface" style={{ background: baru.dot }} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="font-mono font-bold text-heading">{l.hewan?.kode_resi ?? '?'}</span>
                    <time dateTime={l.created_at} className="flex-shrink-0 text-xs text-muted">
                      {diBrowser && new Date(l.created_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </time>
                  </p>
                  <p className="text-xs text-muted">
                    {l.status_lama && (l.status_lama === l.status_baru ? 'Tetap ' : `${STATUS_CONFIG[l.status_lama]?.labelShort} ke `)}
                    <strong style={{ color: baru.color }}>{baru.labelShort}</strong> oleh <span className="font-semibold text-body">{pelaku(l)}</span>
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <Paginasi total={filtered.length} halaman={page} perHalaman={perPage} pilihan={[20, 50, 100, 0]} satuan="aktivitas"
        onHalaman={setPage} onPerHalaman={(n) => { setPerPage(n); setPage(1) }} />
    </div>
  )
}
