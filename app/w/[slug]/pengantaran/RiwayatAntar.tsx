'use client'

import { useState } from 'react'
import { History } from 'lucide-react'
import type { PengantaranLog } from '@/types'
import { STATUS_ANTAR_CONFIG } from '@/lib/statusLabels'
import { pesanError } from '@/lib/errors'

const waktu = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Riwayat baru diambil saat dibuka, jadi tidak menambah beban daftar. */
export default function RiwayatAntar({ idJamaah, terbuka = false }: { idJamaah: string; terbuka?: boolean }) {
  const [log, setLog] = useState<PengantaranLog[] | null>(null)
  const [error, setError] = useState('')

  async function muat() {
    setError('')
    try {
      const res = await fetch(`/api/pengantaran?id_jamaah=${idJamaah}`)
      const hasil = await res.json()
      if (!res.ok) throw new Error(hasil.error)
      setLog(hasil.data)
    } catch (e) { setError(pesanError(e, 'Gagal memuat riwayat')) }
  }

  return (
    <details open={terbuka} onToggle={(e) => { if (e.currentTarget.open && !log) muat() }} className="mt-4 rounded-xl border border-line">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3.5 text-sm font-semibold text-body">
        <History size={16} aria-hidden /> Riwayat Pengantaran
      </summary>
      <div aria-live="polite" className="border-t border-line px-3.5 py-2.5 text-xs text-muted">
        {error ? <button type="button" onClick={muat} className="min-h-11 cursor-pointer text-left font-semibold text-gagal">{error}. Ketuk untuk coba lagi.</button>
          : !log ? 'Memuat...'
          : log.length === 0 ? 'Belum ada perubahan yang tercatat.'
          : (
            <ol className="space-y-2.5">
              {log.map((l) => (
                <li key={l.id}>
                  <p className="font-semibold text-body">
                    {l.status_lama && l.status_lama !== l.status_baru && `${STATUS_ANTAR_CONFIG[l.status_lama].label} ke `}{STATUS_ANTAR_CONFIG[l.status_baru].label}
                  </p>
                  <p>{waktu(l.created_at)}, oleh {l.nama_user ?? 'petugas'}{l.kurir && `, kurir ${l.kurir}`}</p>
                  {l.keterangan && <p className="break-words">{l.keterangan}</p>}
                </li>
              ))}
            </ol>
          )}
      </div>
    </details>
  )
}
